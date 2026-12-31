const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
export const dateTime = (iso?: string) => (iso ? when.format(new Date(iso)) : "");
export const peso = (n: number) => `PHP ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const yearLevel = (n: number) => `${n}${["st", "nd", "rd"][n - 1] ?? "th"} year`;
export const isStudentId = (s: string) => /^\d{4}-\d{4}-\d$/.test(s.trim());
/** "2027-01-22" becomes "Jan 22". */
export const dayMonth = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
export const fullDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
export const countOf = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
