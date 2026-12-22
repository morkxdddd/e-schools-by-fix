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
- Если у JWT есть `exp` и он истёк, токен не используется: расширение показывает
  экран входа, а не повторяет запросы с просроченным токеном.
- При `401` несохранённые изменения очищаются, чтобы после повторного входа
  старая пачка не ушла на сервер автоматически.
- Запросы ограничены таймаутом 15 секунд. `GET` при сетевой ошибке
  повторяется один раз; `POST`/`PUT`/`DELETE` не повторяются, чтобы не
  создать дубль.

### Вход и автовход

При отсутствии сессии `staff.e-schools.by` перенаправляет на
`/api/v1/admin/auth/login/employee`, а затем на официальную страницу входа
`https://oauth.rios.unibel.by/Account/Login`. Форма отправляется методом `POST`
на `/Account/Login` и содержит поля `Input.Username`, `Input.Password`,
`Input.ReturnUrl`, `Input.Button=login` и `__RequestVerificationToken`.

Скрипт расширения `login.js` работает только на `oauth.rios.unibel.by`:

- по галочке «Запомнить логин и пароль на этом компьютере» сохраняет логин
  и пароль (открытым текстом) в `chrome.storage.local` под ключом
  `esplus.autologin.v1`;
- на повторном заходе подставляет сохранённые данные в форму и отправляет её;
- ключ `esplus.autologin.attempt.v1` не даёт повторять неудачную попытку
  по кругу; после ошибки вход останавливается до ручного ввода;
- после успешного входа `content.js` на `staff.e-schools.by` очищает метку
  попытки; явный выход с сайта (`data-testid="logout"`) выключает автовход
  и удаляет сохранённые данные.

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
| Предметы с группами | `GET /education/planning/classes/{class}/subjects/by_groups/by_type` |
| Подгруппы предмета (чтение) | `GET /education/planning/classes/{class}/subjects/{subject}/{subject_type}/groups` |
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
`MASTERED`, `NOT_TAKEN`. Подтверждено по JS сайта: для пар
«зач./незач.» и «осв./не осв.» используется один `kind` —
`PASS` и `MASTERED` соответственно. Различие хранится в поле `mark`:

| Символ | `kind` |
|---|---|
| `н` | `ABSENT` |
| `зач.` / `незач.` | `PASS` |
| `освоб.` | `EXEMPT` |
| `осв.` / `не осв.` | `MASTERED` |
| `н/а` | `NOT_TAKEN` |

`NOT_PASS` и `NOT_MASTERED` — это ключи кнопок в интерфейсе сайта, а не
значения, которые уходят в API.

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
GET /education/journal/schools/{school}/classes/{class}/subjects/{subject}/final_marks
```

Ответ — объект `{ [studentId]: [marks] }`, где элемент содержит `uuid`,
`student_id`, `type` (период), `kind`, `mark`, `author`, `dt_update`.

Новая итоговая отметка:

```
POST /education/journal/schools/{school}/classes/{class}/subjects/{subject}/final_marks
{
  "uuid": "",
  "student": "...",
  "kind": "SINGLE",
  "mark": "5",
  "type": "SECOND_QUARTER",
  "author": "",
  "class_id": "...",
  "subject_id": "...",
  "school_id": "..."
}
```

Изменение и удаление существующей отметки — через её `uuid` и версию
`dt_update`:

```
PUT /education/journal/schools/{school}/classes/{class}/subjects/{subject}/final_marks/{uuid}/dt_update/{version}
DELETE /education/journal/schools/{school}/classes/{class}/subjects/{subject}/final_marks/{uuid}/dt_update/{version}
```

В теле `PUT` передаются те же поля, что и при `POST`, с `uuid` существующей
отметки. Массовая операция сайта использует отдельный
`PUT .../final_marks/batch` с `{ type, final_mark_input_without_types, group_id }`;
расширение сохраняет каждую изменённую итоговую отдельным запросом.

## Даты

В коде встречаются `start_ts`, `end_date`, `dt_update`. Формат
(Unix ms / ISO-строка) **не подтверждён** для всех полей. Текущая
нормализация предполагает числовые timestamp; при ISO-строках возможны
ошибки сортировки и выбора четверти.

## Подгруппы (чтение с сервера, правки локальные)

Редактор подгрупп читает серверные данные, но не сохраняет их обратно:

```
GET /education/planning/classes/{class}/subjects/{subject}/{subject_type}/groups
```

`{subject}` — это `educational_subject.school_subject.uuid`, а не `uuid`
самого `educational_subject`. `{subject_type}` — `educational_subject.type`
(обычно `"SUBJECT"`).

Ответ `GET` — массив:

```json
[
  {
    "uuid": "...",
    "name": "1-я подгруппа",
    "summary": "{\"uuid\":\"...\",\"summary\":\"Английский язык\",...}",
    "students": []
  }
]
```

`summary` — строка с JSON-представлением программного предмета
`educational_subject.school_subject.as_json.subject` (не всего
`school_subject.as_json`).

Для предмета с `educational_subject.partition_type: "CLASS"` тот же `GET`
возвращает пустой массив. Это нормальный случай: локальные подгруппы можно
создать в админ-меню, даже если на сервере их нет.

`PUT /education/planning/classes/{class}/subjects/{subject}/{subject_type}/groups`
на сайте существует, но расширение его **не вызывает**: серверное
сохранение подгрупп не работает. Вместо этого правки хранятся локально:

```
chrome.storage.local["esplus.localSubgroups.v1"][
  "{class}:{subject}:{subject_type}"
] = {
  savedAt: <timestamp>,
  groups: [
    {
      uuid: "<uuid или пустая строка>",
      name: "<старое название, для совместимости>",
      teacherId: "<profile_id учителя>",
      teacherName: "<ФИО учителя>",
      studentIds: ["..."]
    }
  ]
}
```

Учитель каждой подгруппы выбирается из
`educational_subjects[].templates[].teacher`; для серверных групп он
сопоставляется по `study_group.name`, затем по порядку. Ученики берутся из
`GET /education/planning/schools/{school}/classes/{class}/students`
(поля `id`, `surname`, `name`, `patronymic`).

Локальная разметка влияет на отображение журнала только в этом браузере:
ученики группируются по подгруппам, а обычный учитель видит только группу
со своим `teacherId` (завуч и классный руководитель класса — все группы).
На сервер, расписание и других пользователей она не влияет. Удаление
локальной записи возвращает серверный список.

## Состав учебной группы

Состав подгруппы читается из endpoint групп выше и может быть визуально
изменён только в локальном хранилище расширения. На сервер эти изменения не
отправляются. Журнал ограничивает список учеников видимой подгруппой, но
итоговые и план по-прежнему используют учеников класса, поэтому перед
массовой операцией нужно проверять состав подгруппы вручную.

## Известные ограничения контракта

1. Нет подтверждённого частичного `PUT` урока без `marks`.
2. Не подтверждён формат дат.
3. Формат `final_marks` сверен с кодом сайта; для всех периодов и групп остаётся проверить на реальных данных.
4. Состав подгруппы читается с сервера, но серверное сохранение не используется; правки локальные.
