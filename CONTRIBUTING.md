# Работа над PostCode

1. Возьмите задачу в GitHub Issues. Укажите в ней ответственного и ожидаемый результат.
2. Обновите `main` и создайте ветку вида `feature/a6-history` или `fix/document-print`.
3. Делайте коммиты по смыслу. Например, `fix: preserve document filters when navigating back`.
4. Проверьте изменения через `docker compose up --build --wait -d`. Изолированный запуск и тестовые ШИ есть в [сценарии приёмки](backend/docs/acceptance.md).
5. Откройте PR в `main`, привяжите задачу через `Closes #номер` и укажите, какие сценарии проверили. Дождитесь проверки Compose и ревью коллеги.

Контракты frontend и backend находятся в `shared/`. При изменении API обновите [контракт](backend/docs/api-contract.md) и проверьте обоих потребителей. Для примеров и скриншотов используйте синтетические данные.
