"""Generate editable Figma frames. Run from any working directory."""
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BG, INK, MUTED, GREEN, BORDER = "#f7f8f8", "#173641", "#52605f", "#126963", "#e3e7e6"


def rect(x, y, w, h, fill, radius=0, stroke="none"):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{radius}" fill="{fill}" stroke="{stroke}"/>'


def text(x, y, value, size=15, fill=INK, weight=400):
    return (f'<text x="{x}" y="{y}" fill="{fill}" font-family="Inter, Arial, sans-serif" '
            f'font-size="{size}" font-weight="{weight}">{escape(value)}</text>')


def button(x, y, label, width, primary=True):
    return (rect(x, y, width, 38, GREEN if primary else "#ffffff", 8, GREEN)
            + text(x + 12, y + 25, label, 14, "#ffffff" if primary else GREEN, 650))


def photo_icon(x, y):
    return (rect(x, y, 42, 40, "#ffffff", 8, BORDER)
            + f'<g transform="translate({x + 9} {y + 8})" fill="none" stroke="{GREEN}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
            + '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/>'
            + '<path d="m3.2 17 4.1-4.1a2 2 0 0 1 2.8 0l2 2 3.2-3.2a2 2 0 0 1 2.8 0l2.7 2.7"/></g>')


def field(x, y, label, value, width):
    return (text(x, y, label, 13, INK, 650)
            + rect(x, y + 9, width, 40, "#ffffff", 8, BORDER)
            + text(x + 11, y + 35, value, 15, MUTED))


def note(x, y, title, description, width, error=False):
    return (rect(x, y, width, 70, "#fff1ee" if error else "#e4f3ee", 8)
            + text(x + 14, y + 24, title, 15, "#983a2c" if error else GREEN, 700)
            + text(x + 14, y + 48, description, 14))


def frame(x, y, title, active, body):
    tabs = []
    for i, tab in enumerate(("Обработка", "Ёмкости", "Документы", "История")):
        left = 22 + i * 126
        tabs.append(rect(left, 65, 116, 38, "#e0ebe7" if tab == active else "#f0f2f1", 8)
                    + text(left + 12, 90, tab, 14, "#145951" if tab == active else "#334443", 650))
    return (f'<g id="{active}-{y}-{x}" transform="translate({x} {y})">'
            + rect(0, 0, 720, 478, BG, 12, BORDER) + rect(1, 1, 718, 50, "#ffffff", 10)
            + text(22, 32, "PostCode · Исходящая почта", 17, INK, 700)
            + text(403, 32, "ОПС 620000", 13, MUTED)
            + text(505, 32, "Демо-оператор", 13, INK, 650)
            + text(645, 32, "Выйти", 13, GREEN, 650)
            + "".join(tabs) + text(22, 145, title, 24, INK, 700)
            + rect(22, 164, 676, 292, "#ffffff", 12, BORDER) + body + '</g>')


def save(path, width, height, frames):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
           f'viewBox="0 0 {width} {height}">' + rect(0, 0, width, height, "#ffffff")
           + "\n" + "\n".join(frame.replace("><", ">\n<") for frame in frames) + "\n</svg>\n")
    (ROOT / path).write_text(svg, encoding="utf-8")


search = (field(94, 200, "Штрихкод отправления", "Введите или отсканируйте штрихкод", 372)
          + button(483, 210, "Найти отправление", 183)
          + photo_icon(42, 209)
          + rect(42, 269, 17, 17, "#ffffff", 4, GREEN)
          + text(69, 283, "Вкладывать автоматически после проверки", 14)
          + note(42, 306, "Готово к сканированию", "Введите номер с этикетки или поднесите её к сканеру.", 624))
admission = (text(42, 206, "80001234567893", 24, INK, 700)
             + text(42, 236, "Письмо · 250 г · Индекс назначения 101000")
             + text(42, 277, "Можно обрабатывать", 17, GREEN, 700)
             + button(42, 297, "Подобрать ёмкость", 179))
save("01-operator-workstation.svg", 1500, 514, [
    frame(18, 18, "Подготовка исходящей почты", "Обработка", search),
    frame(756, 18, "Карточка отправления", "Обработка", admission),
])

unknown = (field(94, 200, "Штрихкод отправления", "IN999999999999", 372)
           + button(483, 210, "Найти отправление", 183)
           + photo_icon(42, 209)
           + note(42, 278, "Отправление не найдено",
                  "Сверьте номер с этикеткой. Если он верный, проверьте регистрацию.", 624, True))
packing = (button(42, 183, "Вложить автоматически", 220)
           + text(42, 254, "CNT-DEMO-001 · Открыта", 20, INK, 700)
           + text(42, 285, "DEMO-DIRECTION-01 · Брутто 635 г из 10 000 г")
           + text(42, 312, "Демонстрационная тара · 2 вложения")
           + button(42, 343, "Изменить реквизиты тары", 198, False)
           + button(250, 343, "Закрыть ёмкость", 172, False))
packing_edit = (field(42, 197, "Вид ёмкости", "Демонстрационная тара", 292)
                + field(361, 197, "Модель тары", "Демонстрационная малая модель", 303)
                + field(42, 271, "Номер тары", "QA-01", 292)
                + field(361, 271, "Номер пломбы", "QA-02", 303)
                + text(42, 349, "Масса брутто · 550 г из 10 000 г")
                + button(42, 377, "Сохранить реквизиты", 202))
closing = (text(42, 200, "CNT-DEMO-001 · 2 вложения", 18, INK, 700)
           + note(42, 221, "Закрытие ёмкости заблокировано",
                  "У отправления 80001234567890 не подтверждён допуск.", 624, True)
           + text(42, 321, "Проверьте реквизиты или исключите отправление из состава.")
           + button(42, 354, "Вернуться к составу", 188))
documents = (text(42, 202, "Накладная ф.23а · Напечатан", 20, INK, 700)
             + text(42, 236, "Перед передачей убедитесь, что ярлык каждой ёмкости напечатан.")
             + button(42, 262, "Передать партию водителю", 239)
             + button(298, 262, "Печать", 106, False)
             + text(42, 343, "История печати", 16, INK, 700)
             + text(42, 375, "№ 1 · Успешно"))
history = (field(42, 200, "ШИ", "80001234567893", 300)
           + button(365, 210, "Найти", 103)
           + text(42, 293, "80001234567893 · Передано водителю", 17, INK, 700)
           + text(42, 325, "CNT-DEMO-001 · Состав, связанные документы и события")
           + text(42, 369, "Накладная ф.23а · Версия 1 · Напечатан", 15, GREEN, 650))
fix = (note(42, 182, "Требуется проверка", "Для возврата необходимо указать причину.", 624, True)
       + field(42, 287, "Причина возврата", "Адресат отсутствует", 622)
       + button(42, 367, "Сохранить и проверить", 203))
routing = (text(42, 207, "IN261116000017 · Досыл", 19, INK, 700)
           + button(42, 226, "Проверить направление", 207, False)
           + note(42, 289, "Подходящее правило маршрутизации не найдено",
                  "Сверьте индекс назначения и реквизиты отправления.", 624, True))
pending_dispatch = (text(42, 202, "Накладная ф.23а · Напечатан", 20, INK, 700)
                    + note(42, 225, "Что осталось перед передачей", "Распечатайте ярлык ёмкости CNT-DEMO-001.", 624)
                    + button(42, 321, "Открыть ярлык", 168, False))
save("02-workflow-states.svg", 1500, 2498, [
    frame(18, 18, "Отправление не найдено", "Обработка", unknown),
    frame(756, 18, "Комплектация ёмкостей", "Ёмкости", packing),
    frame(18, 514, "Реквизиты ёмкости", "Ёмкости", packing_edit),
    frame(756, 514, "Проверка перед закрытием", "Ёмкости", closing),
    frame(18, 1010, "Документы и передача", "Документы", documents),
    frame(756, 1010, "Журнал действий", "История", history),
    frame(18, 1506, "Исправить реквизиты", "Обработка", fix),
    frame(756, 1506, "Маршрутизация", "Ёмкости", routing),
    frame(18, 2002, "Документы и передача", "Документы", pending_dispatch),
])

auth_login = (field(42, 196, "Логин", "", 376)
              + field(42, 268, "Пароль", "", 376)
              + button(42, 332, "Войти", 376)
              + text(42, 405, "Зарегистрироваться", 14, GREEN, 650))
auth_register = (field(42, 193, "Имя оператора", "", 376)
                 + field(42, 258, "Логин", "", 376)
                 + field(42, 323, "Пароль", "", 376)
                 + button(42, 389, "Создать учётную запись", 376))
save("03-operator-access.svg", 980, 520, [
    rect(x, 18, 460, 478, BG, 14, BORDER)
    + f'<g transform="translate({x} 18)">'
    + rect(22, 72, 416, 388, "#ffffff", 16, BORDER)
    + text(42, 112, "PostCode · Исходящая почта", 16, GREEN, 700)
    + text(42, 149, title, 22, INK, 700)
    + body + '</g>'
    for x, title, body in [(18, "Войти в PostCode", auth_login), (496, "Создать учётную запись", auth_register)]
])
