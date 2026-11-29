export const money = (value: number) => new Intl.NumberFormat("uz-UZ").format(value) + " so‘m";
export const shortDate = (date: Date | string) => new Intl.DateTimeFormat("uz-UZ", { day: "numeric", month: "short", year: "numeric" }).format(new Date(date));
