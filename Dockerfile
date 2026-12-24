
# BJAS application image: Express API + built React frontend.
#
# Runtime only: the final stage has no npm, npx, yarn or corepack, and its Alpine
# packages are upgraded, so the Harbor (Trivy) scan is not filled with findings from
# tools the running server never uses.
#
# Database migrations are NOT run when the container starts. Run them as a separate
# step before rolling out a new version (see k8s/migrate-job.yaml), using this same
# image with the command:
#   node node_modules/prisma/build/index.js migrate deploy
# (that is what "npx prisma migrate deploy" runs; npx itself is not in the image).

# Stage 1: Build React frontend
FROM node:22-alpine AS client-build

WORKDIR /app/client

COPY client/package*.json ./
RUN npm ci

COPY client/ ./
RUN npm run build


# Stage 2: Install server dependencies and generate the Prisma Client
FROM node:22-alpine AS server-build

WORKDIR /app/server

COPY server/package*.json ./
RUN npm ci --omit=dev

COPY server/prisma ./prisma
RUN npx prisma generate


# Stage 3: BJAS application (runtime only)
FROM node:22-alpine AS app

# Security fixes for the base image, then remove the package managers: they are only
# needed while building (stages 1 and 2), and npm alone carries dozens of findings.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-* \
           /root/.npm /tmp/*

WORKDIR /app/server

ENV NODE_ENV=staging
ENV PORT=4000

# Dependencies (with the generated Prisma Client and the Prisma CLI for migrations)
COPY --from=server-build /app/server/node_modules ./node_modules

COPY server/ ./

# Copy React production build
COPY --from=client-build /app/client/dist /app/client/dist

EXPOSE 4000

CMD ["node", "src/index.js"]
