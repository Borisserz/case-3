# case-3 frontend — Vite React SPA + Nginx reverse proxy to backend
FROM node:22-alpine AS build

WORKDIR /web

COPY package.json package-lock.json ./
RUN npm ci

COPY . ./
RUN npm run build

FROM nginx:1.27-alpine

ENV CASE3_PORT=8000

# pdf.js worker may still ship as *.mjs in /assets — ensure global mime map.
# (App also copies worker to /pdf.worker.min.js; belt-and-suspenders.)
RUN if ! grep -qE 'application/javascript[[:space:]]+.*\bmjs\b' /etc/nginx/mime.types; then \
      if grep -qE 'application/javascript[[:space:]]+js;' /etc/nginx/mime.types; then \
        sed -i 's|application/javascript[[:space:]]\{1,\}js;|application/javascript                                 js mjs;|' \
          /etc/nginx/mime.types; \
      else \
        printf '\napplication/javascript                           mjs;\n' >> /etc/nginx/mime.types; \
      fi; \
    fi

# Шаблон: nginx подставляет CASE3_PORT при старте. $host и $uri не трогает.
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /web/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
