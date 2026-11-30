const onesMasculine = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const onesFeminine = ["", "одна", "две", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const teens = ["десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать"];
const tens = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
const hundreds = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"];

function underThousand(value: number, feminine: boolean): string[] {
  const words: string[] = [];
  const hundred = Math.floor(value / 100);
  const rest = value % 100;
  if (hundred) words.push(hundreds[hundred]!);
  if (rest >= 10 && rest < 20) {
    words.push(teens[rest - 10]!);
    return words;
  }
  const ten = Math.floor(rest / 10);
  const one = rest % 10;
  if (ten) words.push(tens[ten]!);
  if (one) words.push((feminine ? onesFeminine : onesMasculine)[one]!);
  return words;
}

function plural(value: number, one: string, few: string, many: string): string {
  const lastTwo = value % 100;
  if (lastTwo >= 11 && lastTwo <= 19) return many;
  const last = value % 10;
  return last === 1 ? one : last >= 2 && last <= 4 ? few : many;
}

export function russianNumberWords(value: number, gender: "masculine" | "feminine" = "masculine"): string {
  if (!Number.isSafeInteger(value) || value < 0 || value > 999_999_999) {
    throw new RangeError("Число должно быть целым от 0 до 999999999");
  }
  if (value === 0) return "ноль";

  const groups = [
    { divisor: 1_000_000, feminine: false, names: ["миллион", "миллиона", "миллионов"] },
    { divisor: 1_000, feminine: true, names: ["тысяча", "тысячи", "тысяч"] },
    { divisor: 1, feminine: gender === "feminine", names: null },
  ];
  let rest = value;
  const words: string[] = [];
  for (const group of groups) {
    const amount = Math.floor(rest / group.divisor);
    rest %= group.divisor;
    if (!amount) continue;
    words.push(...underThousand(amount, group.feminine));
    if (group.names) words.push(plural(amount, group.names[0]!, group.names[1]!, group.names[2]!));
  }
  return words.join(" ");
}
