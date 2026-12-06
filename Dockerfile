FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci
COPY public ./public
COPY src ./src

ARG REACT_APP_TOMTOM_API_KEY
ENV REACT_APP_API_URL=/api
ENV REACT_APP_TOMTOM_API_KEY=${REACT_APP_TOMTOM_API_KEY}
RUN npm run build

FROM nginx:stable-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/build /usr/share/nginx/html
