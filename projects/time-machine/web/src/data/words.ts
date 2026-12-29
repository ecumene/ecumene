/** Letters, numbers and spaces only, for comparing what is typed with what is printed. */
export const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[’']s\b/g, "s")
    .replace(/[^a-z0-9 ]/g, "");
export const split = (s: string) => plain(s).split(" ").filter(Boolean);
/** Whether an address of the records, which can take in several numbers of one side of a street ("12 to 16 Gower Street"), is also that of one number of today. */
export function holds(record: string, said: string) {
  const r = record.match(/^(\d+)[A-Za-z½]?(?: (to|and) (\d+)[A-Za-z½]?)? (.+)$/),
    m = said.match(/^(\d+)[A-Za-z½]? (.+)$/);
  if (!r || !m || plain(r[4]) !== plain(m[2])) return false;
  const n = +m[1],
    a = +r[1],
    b = +(r[3] ?? r[1]);
  return n === a || n === b || (r[2] === "to" && n > a && n < b && (n - a) % 2 === 0);
}
/** Whether a word begins as it was typed but for one slip: a letter too many, one too few, a wrong one, or two that changed places. */
export function slip(typed: string, word: string) {
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i++;
  const rest = typed.slice(i),
    less = rest.slice(1);
  // With only the last letter wrong, the word has to be about as long: Pearl is no slip for Pearson.
  return less === ""
    ? word.length <= typed.length + 1
    : word.startsWith(less, i) ||
        word.startsWith(less, i + 1) ||
        word.startsWith(rest, i + 1) ||
        word.startsWith(less[0] + rest[0] + less.slice(1), i);
}
