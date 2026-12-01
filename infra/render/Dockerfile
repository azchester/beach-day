FROM node:24-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends nginx-light openssh-client tini util-linux \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 12001 snapdly && useradd --uid 12001 --gid snapdly --no-create-home snapdly \
    && groupadd --gid 12002 mail-tunnel && useradd --uid 12002 --gid mail-tunnel --no-create-home mail-tunnel \
    && groupadd --gid 12003 removal-tunnel && useradd --uid 12003 --gid removal-tunnel --no-create-home removal-tunnel

WORKDIR /opt/snapdly
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY *.html *.css *.js favicon.ico ./
COPY assets ./assets
COPY public ./public
COPY server ./server
COPY services ./services
COPY scripts/check-sound-approvals.js ./scripts/
COPY infra/pilot-host/check.js ./infra/pilot-host/
COPY infra/render/start.sh infra/render/readiness.js infra/render/nginx.conf.template ./infra/render/
RUN chmod -R a+rX /opt/snapdly && chmod 0755 infra/render/start.sh

EXPOSE 10000
ENTRYPOINT ["/usr/bin/tini", "--", "/opt/snapdly/infra/render/start.sh"]
