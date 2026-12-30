# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Point a record at a record of another route with `{{ref('/route')}}`, and list the records that point at one under `/route/:id/other`
- Filter a list by any field, sort it with `_sort` and page it with `_page` and `_limit`
- Count the matching records in the `X-Total-Count` header
- Pass arguments to a faker method by position or by name, as in `{{number.int(min: 18, max: 80)}}`
- Generate the same records on every start with `seed`
- Set how many records a route holds with `count`
- Print a TypeScript interface for each route with the `types` command
- Compare a real API with the models with the `check <url>` command
- Check a configuration without starting the server with the `validate` command
- Name the configuration file with `--config`
- Describe every option in a JSON Schema, `schemas/dummyapi.schema.json`
- Answer cross-origin requests, so a frontend on another port can call the API

### Changed

- Require Node.js 26 or later
- Read the configuration from `dummyapi.json` instead of `.dummyapi`, with a required `format_version`
- Rename `api.routesPath` to `api.routes_path`
- Use the keys of faker 10, such as `person.firstName` and `location.city` in place of `name.firstName` and `address.city`
- Keep the type of a generated value: a number or a boolean is no longer a string
- Refuse a configuration with a mistake and name every one, where an unknown key was skipped in silence
- Take the token as `Authorization: Bearer <token>` instead of a `token` header

### Removed

- Remove the `server.loglevel` option, which did nothing
- Remove the `main` entry: the package is a command, not a module to import

### Fixed

- Serve the routes under `server.prefix`, which was always `/api`
- Remove the record on `DELETE /route/:id`, whose route never matched

## [0.9.9] - 2018-05-17

### Added

- Give every record a UUID `id`

### Fixed

- Keep the default `server` or `api` section when the `.dummyapi` file leaves it out

## [0.9.8] - 2018-05-17

### Changed

- Update the model examples in the README

## [0.9.7] - 2018-05-17

### Changed

- Drop the yarn instructions from the README

## [0.9.6] - 2018-05-17

### Changed

- Declare the MIT license and the homepage in the package

## [0.9.5] - 2018-05-17

### Changed

- Require Node.js 8.11.2 or later
- Rewrite the README

## [0.9.4] - 2018-05-17

### Added

- Generate a list from `[model]` or `[model, size]`, with 10 items when no size is given

### Fixed

- Start the server from the installed command, which pointed at a file that no longer existed

## [0.9.3] - 2018-05-16

### Changed

- Lint the sources with ESLint, with no change in behavior

## [0.9.2] - 2018-05-16

### Changed

- Require Node.js 8 or later
- Update faker to 4.1 and Express to 4.16

### Fixed

- Generate nested objects at any depth, where the fourth level was left out

## [0.9.1] - 2018-05-15

### Added

- Read one record at `/route/:id`, create one with `POST` and replace one with `PUT`
- Show the number of records and two sample URLs for each route at start-up

## [0.9.0] - 2018-05-15

### Added

- Load the routes from the file that `api.routesPath` names
- Set the address to listen on with `server.host`

### Changed

- Rewrite the project
- Move the options of `server.general` into `server`
- Rename `server.authorization` to `server.authentication`, with the token as a plain string

### Removed

- Remove the creation, update and removal of records: only the list of a route is served
- Remove the array that picked one of several values

## [0.1.3] - 2015-10-03

### Added

- Serve HTTPS with the files that `server.security.cert` and `server.security.key` name
- Show the key, the certificate and the token at start-up when they are in use

## [0.1.2] - 2015-10-03

### Changed

- Answer a refused request with a JSON message

### Removed

- Remove the authorization by `username` and `password` headers

### Fixed

- Start without a configuration, which crashed on a misspelt variable

## [0.1.1] - 2015-10-03

### Changed

- Say what a `PUT` updated and a `DELETE` removed in their answers
- Refuse a `POST` whose `id` is already taken

## [0.1.0] - 2015-10-02

### Changed

- Extend the README

## [0.0.9] - 2015-10-02

### Changed

- Document the configuration file and the faker keys in the README

## [0.0.8] - 2015-10-01

### Added

- Fill the options a configuration leaves out with their defaults

### Changed

- Serve a sample `/users` route by default, in place of `/address`

## [0.0.7] - 2015-10-01

### Changed

- Replace the `server.general.ports` list with a single `server.general.port`

### Fixed

- Listen on the configured port, which was always 8080

## [0.0.6] - 2015-10-01

### Changed

- Publish again to refresh the README on npm

## [0.0.5] - 2015-10-01

### Changed

- Extend the keywords of the package

## [0.0.4] - 2015-10-01

### Changed

- Add the description of the package

## [0.0.3] - 2015-10-01

### Changed

- Rename the package from `dummy-api` to `node-dummy-api`, and allow it to be published

## [0.0.2] - 2015-10-01

### Added

- Serve a REST API from the models in a `.dummyapi` file or the `DUMMY_API_CONFIG` variable
- List, read, create, update and delete the records of every route
- Generate values from faker keys such as `{{name.firstName}}`, in nested objects too
- Pick one of several values with an array
- Require a `token` header, or `username` and `password` headers, when authorization is on
- Print the configuration and the endpoints at start-up
