// GET /docs: a web page that draws the API description with Swagger UI.
// The browser downloads Swagger UI from a CDN, so nothing is installed here.

// An exact version, so the page cannot change under us.
const SWAGGER_UI = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0";

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Tomato API</title>
    <link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.css">
  </head>
  <body>
    <div id="docs"></div>
    <script src="${SWAGGER_UI}/swagger-ui-bundle.js"></script>
    <script>SwaggerUIBundle({ url: "/docs/openapi.json", dom_id: "#docs" });</script>
  </body>
</html>`;

export function GET(): Response {
  return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
