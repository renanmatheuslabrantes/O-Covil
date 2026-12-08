if (typeof document !== "undefined" && isChristmasThemeActive()) {
  document.body.classList.add("christmas-theme");
}

export function isChristmasThemeActive(date = new Date()) {
  const dateParts = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "numeric",
    timeZone: "America/Sao_Paulo"
  }).formatToParts(date);
  const month = Number(dateParts.find((part) => part.type === "month")?.value);
  const day = Number(dateParts.find((part) => part.type === "day")?.value);

  return (month === 12 && day >= 8) || (month === 1 && day <= 1);
}
