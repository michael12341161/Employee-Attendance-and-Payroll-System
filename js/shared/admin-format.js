export function toTitleCase(s){
  return String(s || '')
    .toLowerCase()
    .split(/([ -])/)
    .map(part => (/^[ -]$/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join('');
}
