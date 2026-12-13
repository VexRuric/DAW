/** Today as YYYY-MM-DD in the viewer's time zone. toISOString() is UTC and rolls over early in the Americas. */
export function localToday() {
  return new Date().toLocaleDateString('en-CA')
}
