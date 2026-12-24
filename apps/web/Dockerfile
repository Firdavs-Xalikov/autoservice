# Frontend production image (served by nginx)
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/backend/package.json apps/backend/
COPY apps/web/package.json apps/web/
RUN npm install
COPY apps/web ./apps/web
WORKDIR /app/apps/web
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
ENV PORT=80 BACKEND_URL=http://backend:3000 NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
EXPOSE 80
