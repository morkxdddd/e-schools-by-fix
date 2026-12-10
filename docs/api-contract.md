# API-контракт электронного журнала (рабочие заметки)

Статус: частично подтверждено наблюдением за реальными запросами сайта
`staff.e-schools.by`; спорные места помечены как **не проверено**.

Расширение использует те же API, что и сайт, и текущую сессию браузера.
Токен не логируется и не передаётся третьим сторонам.

## База и авторизация

- База: `/api/v1`
- Заголовок: `Authorization: <raw JWT>` (без префикса `Bearer`)
- Токен: `localStorage["e-school-auth-staff"].authToken`
- При `401` расширение считает сессию истёкшей; при `403` — показывает ошибку.

## Роли

`GET /admin/auth/me` возвращает `roles`. В рабочей учётной записи наблюдались
`TEACHER` и `HEAD_TEACHERS`. При наличии `HEAD_TEACHERS` сайт показывает в
журнале все классы школы и все предметы, включая журналы других учителей.
Расширение в этом случае добавляет раздел «Все классы».

## Чтение

| Назначение | Метод и путь |
|---|---|
| Профиль | `GET /admin/auth/me` |
| Учебный год | `GET /education/planning/school_year` |
| Периоды | `GET /education/planning/time_activities` |
| Классы | `GET /education/planning/schools/{school}/classes?q={filter}` |
| Предметы класса | `GET /education/planning/classes/{class}/educational_subjects` |
| Ученики | `GET /education/planning/schools/{school}/classes/{class}/students` |
| Уроки и отметки | `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/lessons/whole?quarter={q}&group_id={group}` |
| План уроков | `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/lessons?quarter={q}&group_id={group}` |
| Детали урока | `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/lessons/{lesson}` |
| Итоговые | `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/final_marks` |

`quarter` — идентификатор периода (`FIRST_QUARTER`…`FOURTH_QUARTER`, `YEAR`).
`group_id` для негруппового предмета совпадает с `class`.

## Отметки

Создание:

```
POST /education/journal/schools/{school}/lessons/{lesson}/marks
{
  "uuid": "",
  "student": "<student uuid>",
  "comment": "",
  "kind": "SINGLE",
  "mark": "5",
  "type": "CLASSWORK"
}
```

Изменение:

```
PUT /education/journal/schools/{school}/lessons/{lesson}/marks/{mark}/dt_update/{dt_update}
```

Удаление:

```
DELETE /education/journal/schools/{school}/lessons/{lesson}/marks/{mark}/dt_update/{dt_update}
```

Наблюдавшиеся `kind`: `SINGLE`, `DOUBLE`, `ABSENT`, `PASS`, `EXEMPT`,
`MASTERED`, `NOT_TAKEN`. Соответствие отрицательных символов
(«незач.», «не осв.») отдельным enum-значениям **не проверено**.
Символы: `н`, `зач.`, `незач.`, `освоб.`, `осв.`, `не осв.`, `н/а`.

`type` (вид работы): `CLASSWORK`, `HOMEWORK`, `PRACTICAL_WORK`,
`LABORATORY_WORK`, `CREATIVE_WORK`, `SUMMARY`, `DICTATION`, `TEST`,
`INDEPENDENT_WORK`, `ESSAY`, `KNOWLEDGE_CONTROL`, `BY_HEART`, `TRANSLATION`.

`dt_update` обязателен для изменения и удаления. Расширение не отправляет
запрос без известной версии: при отсутствии `dt_update` перечитывает урок,
а если версия так и не получена — прерывает операцию с понятной ошибкой.

## Урок (тема, домашнее задание)

```
PUT /education/journal/schools/{school}/classes/{class}/lessons/{lesson}/dt_update/{dt_update}
{
  "uuid": "...",
  "type": null,
  "topic": "...",
  "comment": "...",
  "homework": "...",
  "message": "...",
  "marks": [{ "uuid": "...", "student": "...", "mark": "5", "kind": "SINGLE", "type": null, "comment": "" }],
  "homework_attachments": [{ "uuid": "..." }],
  "homework_links": [{ "link": "..." }],
  "homework_target_id": null,
  "number": 1
}
```

Перед `PUT` расширение перечитывает детали урока, чтобы не затереть
отметки, выставленные параллельно, и сохраняет `uuid` существующих отметок.

**Не проверено:** принимает ли API частичное тело без `marks`. Если
подтвердится — блок `marks` можно перестать отправлять при сохранении темы.

## Итоговые

```
POST /education/journal/schools/{school}/classes/{class}/subjects/{subject}/final_marks
{
  "type": "SECOND_QUARTER",
  "final_mark_input_without_types": [
    { "uuid": "...", "student": "...", "kind": "SINGLE", "mark": "5", "author": "" }
  ],
  "group_id": "..."
}
```

Форма ответа `GET final_marks` в коде нормализуется как объект
`{ [studentId]: [marks] }`; фактическая форма **не проверена** для всех
периодов и групп.

## Даты

В коде встречаются `start_ts`, `end_date`, `dt_update`. Формат
(Unix ms / ISO-строка) **не подтверждён** для всех полей. Текущая
нормализация предполагает числовые timestamp; при ISO-строках возможны
ошибки сортировки и выбора четверти.

## Состав учебной группы

Endpoint состава группы **не найден/не подтверждён**. Сейчас для группового
предмета список учеников берётся из класса. Перед массовым выставлением
отметок в групповом предмете нужно проверять состав группы вручную.

## Известные ограничения контракта

1. Нет подтверждённых enum для «незачёт» и «не освоил».
2. Нет подтверждённого частичного `PUT` урока без `marks`.
3. Не подтверждён формат дат.
4. Не подтверждена форма `final_marks` для всех периодов.
5. Нет подтверждённого endpoint состава группы.
