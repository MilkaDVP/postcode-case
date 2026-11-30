# Макеты рабочего места PostCode

| Файл | Фреймы для импорта в Figma |
| --- | --- |
| [01-operator-workstation.svg](01-operator-workstation.svg) | Поиск отправления и карточка с результатом проверки |
| [02-workflow-states.svg](02-workflow-states.svg) | Ошибка поиска, маршрутизация, комплектация, реквизиты тары, отказ при закрытии, документы и история |
| [03-operator-access.svg](03-operator-access.svg) | Вход и создание учётной записи |
| [print-templates](print-templates/) | Ярлык тары и накладная ф.23а |

Импортируйте SVG в проект Figma и разнесите группы по фреймам. Для связей между фреймами используйте [карту переходов](handoff/interaction-map.md). Когда меняется приложение, обновите генератор и запустите `python3 Figma/source/make_svg.py`.

В макетах используются синтетические ШИ, ёмкости и направления. Фактические экраны браузера и проверяемые пути доступны в [сценарии приёмки](../backend/docs/acceptance.md).

По фактическим отступам и адаптивности сверяйтесь со [скриншотами браузерной проверки](../docs/screenshots/usability/after/). Для визуальных решений использованы ориентиры по вводу номера и иерархии действий. [Отслеживание Почты России](https://info.pochta.ru/support/popular-questions/tracking/products-location) · [Кнопки Контур.Гайдов](https://guides.kontur.ru/components/actions/button/)
