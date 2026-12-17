import { randomUUID } from 'node:crypto'
import { createClient } from '@/lib/supabase-server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { validateImage } from '@/lib/upload'

// Uploads a show icon for the Show Planner. Returns the public URL; the planner saves it on the show.
// Every upload gets its own file name, so replacing an icon never overwrites one a past show still uses.
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const role = (user.app_metadata as Record<string, unknown>)?.role
  if (!['admin', 'creative', 'writer'].includes(role as string)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const formData = await request.formData()
  const file = formData.get('file') as File | null
  if (!file) return Response.json({ error: 'Missing file' }, { status: 400 })
  const image = validateImage(file)
  if ('error' in image) return Response.json({ error: image.error }, { status: 400 })

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return Response.json({ error: 'Service key not configured' }, { status: 500 })
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey)

  const path = `show-icons/${randomUUID()}.${image.ext}`
  const bytes = await file.arrayBuffer()
  const { error: uploadErr } = await admin.storage
    .from('renders')
    .upload(path, bytes, { upsert: false, contentType: image.contentType })
  if (uploadErr) return Response.json({ error: uploadErr.message }, { status: 500 })

  const { data: { publicUrl } } = admin.storage.from('renders').getPublicUrl(path)
  return Response.json({ publicUrl })
}
