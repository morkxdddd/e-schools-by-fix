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
| Ученики класса | `GET /education/planning/schools/{school}/classes/{class}/students` |
| Ученики школы (страница) | `GET /institution/schools/{school}/students/page?q={filter}&page={page}&size={size}` |
| Карточка ученика | `GET /institution/schools/{school}/students/{student}` |
| Классы учеников | `POST /education/planning/schools/{school}/classes/by_students` |
| Уроки и отметки | `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/lessons/whole?quarter={q}&group_id={group}` |
| План уроков | `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/lessons?quarter={q}&group_id={group}` |
| Детали урока | `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/lessons/{lesson}` |
| Итоговые | `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/final_marks` |

`quarter` — идентификатор периода (`FIRST_QUARTER`…`FOURTH_QUARTER`, `YEAR`).
`group_id` для негруппового предмета совпадает с `class`.

## Ученики школы

Страница учеников (подтверждено на реальном запросе):

```
GET /institution/schools/{school}/students/page?q=%7B%7D&page=0&size=10
```

Ответ:

```json
{
  "number": 0,
  "size": 10,
  "total_pages": 162,
  "total_elements": 1618,
  "number_of_elements": 10,
  "first": true,
  "last": false,
  "content": [
    {
      "profile_id": "...",
      "last_name": "...",
      "first_name": "...",
      "middle_name": "...",
      "gender": "мужской",
      "birthdate": 1245369600000,
      "age": 17,
      "parallel": 11,
      "status": "ACTIVE",
      "dt_admission": "25.08.2025",
      "dt_exclusion": null,
      "accounting_in_rios": "подлежит учету"
    }
  ]
}
```

`birthdate` — Unix ms. В ответе страницы нет класса; классы подтягиваются
отдельным запросом:

```
POST /education/planning/schools/{school}/classes/by_students
{
  "school_period": "00000000-0000-2026-2027-000000000000",
  "students": ["<profile_id>", "..."]
}
```

`school_period` — `uuid` учебного года из `GET /education/planning/school_year`.
Ответ — объект, ключ которого `profile_id`, значение — массив классов:

```json
{
  "<profile_id>": [
    {
      "uuid": "...",
      "class_number": "11А",
      "label": "А",
      "level": 11,
      "amount_of_students": 30,
      "teacher_id": "...",
      "dt_disbanded": null,
      "dates_change_log": []
    }
  ]
}
```

Карточка ученика:

```
GET /institution/schools/{school}/students/{profile_id}
```

Содержит `profile_id`, `status`, `dt_admission`, `dt_exclusion`,
`last_name`, `first_name`, `middle_name`, `gender`, `birthdate` (Unix ms),
`age`, `parallel`, адрес (`address_post_index`, `address_region`,
`address_district`, `address_settlement_type`, `address_settlement`,
`address_street_type_name`, `address_street`, `address_house`,
`address_housing`, `address_building_number`), `phone_number`,
`personal_number`, `citizenship`, `status_in_rb`, `health_group`,
`is_on_military_record`, `relating_with_army`, `form_education`,
`general_education_level`, `language`, `foreign_languages`,
`is_getting_special_education`, `is_individual_program`,
`is_home_education`, `is_extended_day_group` и другие поля.

Список учеников класса (`.../classes/{class}/students`) использует другую
форму: `id`, `surname`, `name`, `patronymic`, `dt_birthday` (строка
`14.06.2009`), `gender`, `health_group`, `dt_from`, `dt_to`,
`dates_change_log`.

## Успеваемость ученика

Готового endpoint успеваемости нет. Вкладка «Успеваемость» собирает данные
на клиенте:

1. `POST /education/planning/schools/{school}/classes/by_students` — классы ученика;
2. `GET /education/planning/classes/{class}/educational_subjects` — предметы и группы;
3. `GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/lessons/whole?quarter={q}&group_id={group}`
   — уроки; отметка ученика берётся из `lessons[].student_marks[studentId]`.

Для предмета с несколькими группами запросы выполняются по каждой группе,
результаты объединяются по `lesson.uuid` и сортируются по `start_ts`.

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
