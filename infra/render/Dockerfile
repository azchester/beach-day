FROM node:24-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends nginx-light tini util-linux sudo \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 12001 snapdly && useradd --uid 12001 --gid snapdly --no-create-home snapdly \
    && groupadd --gid 12002 illustrator && useradd --uid 12002 --gid illustrator --no-create-home illustrator \
    && useradd --uid 12003 --no-create-home --shell /usr/sbin/nologin aaronchester

WORKDIR /opt/snapdly
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY *.html *.css *.js favicon.ico ./
COPY assets ./assets
COPY public ./public
COPY server ./server
COPY services ./services
COPY scripts/check-sound-approvals.js ./scripts/
COPY infra/render/start.sh infra/render/readiness.js infra/render/check-avatar.js infra/render/nginx.conf.template ./infra/render/
RUN chmod -R a+rX /opt/snapdly && chmod 0755 infra/render/start.sh

COPY --chmod=0755 infra/render/snapdly-operator /usr/local/sbin/snapdly-operator
COPY --chmod=0644 infra/render/operator-policy.json /etc/snapdly-operator-policy.json
RUN printf '%s\n' 'aaronchester ALL=(snapdly) NOPASSWD: NOSETENV: /usr/local/sbin/snapdly-operator invite *' > /etc/sudoers.d/snapdly-invites \
    && chmod 0440 /etc/sudoers.d/snapdly-invites && visudo -cf /etc/sudoers

EXPOSE 10000
ENTRYPOINT ["/usr/bin/tini", "--", "/opt/snapdly/infra/render/start.sh"]
