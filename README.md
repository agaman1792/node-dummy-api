# node-dummy-api [![CI](https://github.com/agaman1792/node-dummy-api/actions/workflows/ci.yml/badge.svg?branch=master&event=push)](https://github.com/agaman1792/node-dummy-api/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/node-dummy-api)](https://www.npmjs.com/package/node-dummy-api) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**Describe one record. Get a whole REST API.**

node-dummy-api is a mock server: one JSON file becomes a REST API full of realistic fake data. No code, no database, no waiting for the real backend.

## Features

- **Typed data.** Values come from [faker](https://fakerjs.dev) and keep their type: a number stays a number.
- **Repeatable.** A `seed` generates the same records on every start.
- **Relations.** [`ref`](#models) points a record at a record of another route.
- **Complete API.** Read, create, replace and delete on [every route](#api), then filter, sort and page the lists.
- **TypeScript types.** `npx node-dummy-api types` prints an interface for each route.
- **Drift check.** `npx node-dummy-api check <url>` shows where the real API differs from your models, and fails a CI job when it does.
- **Clear errors.** `npx node-dummy-api validate` names every mistake in the file, with the option it sits in.
- **Zero setup.** Without a file, `npx node-dummy-api` serves 100 sample users.

## Quickstart

**1. Describe a record** in a `dummyapi.json` file. The model is shaped like the response you want:

```json
{
  "format_version": 1,
  "seed": 7,
  "api": {
    "routes": [{
      "path": "/items",
      "model": {
        "name": "{{commerce.productName}}",
        "price": "{{number.float(min: 1, max: 99, fractionDigits: 2)}}",
        "tags": ["{{commerce.productAdjective}}", 2],
        "stock": { "count": "{{number.int(50)}}", "unit": "pcs" }
      }
    }]
  }
}
```

**2. Start the server** next to it with Node.js 26 or later, then call it from another terminal:

```sh
npx node-dummy-api
curl "http://localhost:8080/api/items?_limit=1"
```

```json
[{
  "id": "8147ac61-4e37-4e09-bf38-e28ca737575d",
  "name": "Generic Marble Chicken",
  "price": 45.38,
  "tags": ["Gorgeous", "Oriental"],
  "stock": { "count": 18, "unit": "pcs" }
}]
```

## Models

| You write | You get |
| --- | --- |
| `"{{person.firstName}}"` | A value from the [faker API](https://fakerjs.dev/api/), with its own type |
| `"{{number.int(min: 18, max: 80)}}"` | The same with arguments, written the way a call is |
| `"{{helpers.arrayElement(['s', 'm', 'l'])}}"` | One of several values |
| `"{{person.firstName}} {{person.lastName}}"` | A string with each expression filled in |
| `"pcs"`, `5`, `true`, `null` | The same value in every record |
| `[model]`, `[model, 3]` | A list of 10 values, or of 3 |
| `{ "key": model }` | An object, generated key by key |
| `"{{ref('/users')}}"` | The `id` of a random user |

- **Ids:** every record gets a UUID `id`. Define `id` in the model to make your own.
- **Size:** a route holds 100 records, or the `count` you give it, up to 10,000.
- **Dates:** a `seed` does not pin `date.past` and the like, which count from the moment the server starts. Pin them with a `refDate`, as in `{{date.past(refDate: '2026-01-01T00:00:00Z')}}`.

## API

Every route serves the same endpoints, shown here for `/users`:

```http
GET    /api/users                         # the list
GET    /api/users/:id                     # one record
GET    /api/users/:id/posts               # the posts that ref this user
POST   /api/users                         # 201, with a UUID id unless the body has one
PUT    /api/users/:id                     # replaces the record, keeps its id
DELETE /api/users/:id                     # returns the removed record
GET    /api/users?status=open&status=new  # filter by a field: either value
GET    /api/users?address.city=Rome       # reach into an object, or into each item of a list
GET    /api/users?_sort=-age,name         # age descending, then name
GET    /api/users?_page=2&_limit=20       # the second page of 20, or of 10 without _limit
```

- **Total:** the `X-Total-Count` header counts the matching records, before paging.
- **Errors:** JSON such as `{ "error": "Not found" }`, with `400` for a bad body or query, `404` for an unknown id and `409` for an id that is taken.
- **Storage:** changes live in memory, and are gone when the server stops.
- **CORS:** open, so a frontend on another port can call the API.

## More

- **Commands and flags:** `npx node-dummy-api --help`
- **Port, prefix, token and HTTPS:** options of the file, all in the [JSON Schema](schemas/dummyapi.schema.json), which your editor can complete from
- **Files to start from:** the [examples](examples/README.md)
- **Coming from 0.9.9:** the [changelog](CHANGELOG.md)
- **Working on the code:** [CONTRIBUTING.md](CONTRIBUTING.md)
