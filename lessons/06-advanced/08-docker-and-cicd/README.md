---
title: "Docker, CI and deployment"
summary: "A small safe image, a pipeline that stops bad code, and ways to release without fear."
minutes: 25
asked: often
---

# 6.8 Docker, CI and deployment

"It works on my machine" is the sentence that made Docker famous. An **image** contains your code *and* everything it needs: Node, libraries, settings. A **container** is a running image. It behaves the same everywhere.

## A good Dockerfile

This is the one from the repository:

```dockerfile
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY app ./app
USER node
EXPOSE 3000
CMD ["node", "app/src/server.ts"]
```

Why each detail:

- **`package.json` before the code.** Docker caches each step. As long as dependencies do not change, `npm ci` is skipped, and the build takes seconds.
- **Two stages.** Build tools stay in the first stage. The final image has only what runs.
- **`npm ci --omit=dev`**: exact versions, no test tools.
- **`USER node`**: not root. If someone breaks in, they can do less.
- **`CMD` as a list**: Node is process 1 and receives SIGTERM.
- **`.dockerignore`** with `node_modules`, `.git` and `.env`. Otherwise secrets end up in the image.
- **Never** pass secrets with `ENV` or `ARG`. They stay readable in the image forever.

One image for all environments. Only the environment variables change.

## CI: every change is checked

**Continuous integration**: each push runs the same checks on a clean machine. The [workflow of this repository](../../../.github/workflows/ci.yml) starts real PostgreSQL and Redis services and runs:

```text
npm ci  ->  typecheck  ->  tests with PostgreSQL and Redis  ->  all lesson examples
```

Fast checks first, so that a type error is reported after 30 seconds and not after 10 minutes. Protect the main branch: no merge without green checks and a review.

## CD: releasing

| Strategy | How | Good for |
| --- | --- | --- |
| **Rolling** | replace instances one by one | the default |
| **Blue-green** | a complete second environment, then switch | instant rollback |
| **Canary** | 5% of traffic to the new version, watch, then more | risky changes |
| **Feature flags** | code is deployed but switched off | separate *deploying* from *releasing* |

Migrations run **before** the new code and must work with the old code too (expand and contract, lesson 4.6). Otherwise rolling back is impossible.

## Kubernetes in one minute

- **Pod**: one or more containers that run together
- **Deployment**: "I want 3 copies of this version", with rolling updates
- **Service**: one stable address for all copies
- **Ingress**: the entrance from the internet, with TLS
- **ConfigMap / Secret**: settings and secrets
- **HPA**: more copies when the load rises

You do not need Kubernetes to begin. A container platform (Cloud Run, ECS, Fly.io, Render, Railway) runs the same image with much less work.

## Memory in containers

If a container uses more than its limit, it is killed: exit code **137**. Tell V8 the limit: `node --max-old-space-size=384` for a container with 512 MB. The rest is for buffers, stacks and native code.

## Interview questions

### How do you make a Docker image small and safe?
A slim base image, multi-stage build, only production dependencies, a non-root user, a `.dockerignore`, pinned versions, and regular rebuilds with vulnerability scans.

### Why copy package.json before the source code?
Docker caches layers. Dependencies change rarely, so their layer is reused, and only the code layer is rebuilt.

### What does your CI pipeline do?
Clean install from the lockfile, type check, lint, tests against real services, build the image, and scan it. After the merge, deploy to staging, run smoke tests, and then to production, with an easy rollback.

### Blue-green versus canary?
Blue-green switches all traffic at once between two full environments and can switch back immediately. Canary moves a small share first and limits the damage of a mistake, but needs good metrics to judge.

### What do you do when a deployment goes wrong?
Roll back first, then investigate. This requires that the previous image is available and migrations are backward compatible.

## Exercises

### Improve this Dockerfile
```dockerfile
FROM node
COPY . .
RUN npm install
ENV DB_PASSWORD=secret
CMD npm start
```
<details>
<summary>Show the answer</summary>

No version (use `node:24-alpine`), no `WORKDIR`, all files copied before the install (no caching, and local `node_modules` included), `npm install` in place of `npm ci --omit=dev`, a secret in the image, root user, and npm as process 1, so signals get lost.

</details>

## One-liners
- **Image**: "Build once, run the same image everywhere, change only the environment."
- **Layers**: "Dependencies first, code last."
- **Release**: "Deploying and releasing are two things; feature flags separate them."
- **137**: "Exit code 137 means killed, usually for memory."

## Read more
- [Docker: Building best practices](https://docs.docker.com/build/building/best-practices/)
