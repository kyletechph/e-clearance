const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
export const dateTime = (iso?: string) => (iso ? when.format(new Date(iso)) : "");
export const peso = (n: number) => `PHP ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const yearLevel = (n: number) => `${n}${["st", "nd", "rd"][n - 1] ?? "th"} year`;
export const isStudentId = (s: string) => /^\d{4}-\d{4}-\d$/.test(s.trim());
