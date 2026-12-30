# Examples

Complete configurations to start from. Each one shows a different part of what a file can do.

| To | Do |
| --- | --- |
| Use one in your project | Save it as `dummyapi.json`, then run `npx node-dummy-api` next to it |
| Keep the name of the file | `npx node-dummy-api --config blog.json` |
| Run one from a clone of this repository | `npm start -- --config examples/blog.json` |

## [blog.json](blog.json)

Four related routes: users, tags, posts and comments.

- **A reference:** the `authorId` of a post is the `id` of a user.
- **A list of references:** the `tagIds` of a post are the ids of two tags.
- **Nested lists:** `GET /api/users/<id>/posts` and `GET /api/posts/<id>/comments`.

```sh
curl "http://localhost:8080/api/posts?published=true&_sort=title&_limit=3"
```

## [shop.json](shop.json)

One route of products, with typed values.

- **Your own id:** `SKU-` and six digits, in place of a UUID.
- **One of several values:** `size` is `s`, `m` or `l`, and the TypeScript type says so.
- **A pinned date:** with `refDate`, `addedAt` is the same on every start.
- **A named type:** `npx node-dummy-api types` prints `Product`, the `type` of the route.

```sh
curl "http://localhost:8080/api/products?size=m&_sort=-price&_limit=3"
```

## [server.json](server.json)

The options around the routes.

- **Port and prefix:** the API is served at `http://localhost:3000/v1`.
- **A token:** every request needs the header `Authorization: Bearer local-dev-token`.
- **Renamed query parameters:** `page`, `per_page` and `order` in place of `_page`, `_limit` and `_sort`.

```sh
curl -H "Authorization: Bearer local-dev-token" "http://localhost:3000/v1/orders?page=2&per_page=5&order=-total"
```
