// Self-test (gates/selftest): its test never reaches the odd branch, so src/lib/ coverage drops.
export function parity(n: number): 'even' | 'odd' {
  if (n % 2 === 0) return 'even';
  return 'odd';
}
