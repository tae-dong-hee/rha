const colorPattern = /^#[0-9a-fA-F]{6}$/;

export function fallbackInstructorColor(instructorId: number) {
  const token = getComputedStyle(document.documentElement)
    .getPropertyValue(`--instructor-${(instructorId + Math.floor(instructorId / 6)) % 6}`)
    .trim();
  return colorPattern.test(token) ? token.toUpperCase() : "#526B61";
}
