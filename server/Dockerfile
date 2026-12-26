# hvaskerder server. Build context is the REPO ROOT (the image copies server/ and skills/):
#   docker build --platform linux/amd64 -f server/Dockerfile -t hvaskerder-server .
# (Google Chrome stable ships for amd64 only.) Railway: RAILWAY_DOCKERFILE_PATH=/server/Dockerfile,
# root directory unset. See server/README.md.
FROM oven/bun:1.4.3-debian

# The instagram skill reads its posts with this program (https://github.com/hoaj/instagram-posts-plugin); a newer one is a new number and checksum here.
ARG INSTAGRAM_POSTS_VERSION=0.1.1
ARG INSTAGRAM_POSTS_SHA256=9937b464a1963048b0707f196ac821d94f9cfe1fa6e4e1c7146c66a82e72e96d

# Google Chrome stable from Google's apt repo (installs to /opt/google/chrome/chrome) and Noto fonts.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg fonts-noto-core \
 && curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google.gpg \
 && echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google.gpg] https://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google-chrome.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends google-chrome-stable \
 && curl -fsSL -o /usr/local/bin/instagram-posts "https://github.com/hoaj/instagram-posts-plugin/releases/download/v${INSTAGRAM_POSTS_VERSION}/instagram-posts-linux-x64" \
 && echo "${INSTAGRAM_POSTS_SHA256}  /usr/local/bin/instagram-posts" | sha256sum -c - \
 && chmod 755 /usr/local/bin/instagram-posts \
 && apt-get purge -y --auto-remove curl gnupg \
 && rm -rf /var/lib/apt/lists/*
ENV SITE_CLI_CHROME=/opt/google/chrome/chrome

WORKDIR /app
# One writable state folder per skill (the skills write their state under SITE_CLI_HOME = <stateRoot>/<skill>, by default /tmp/hvaskerder-state/<skill>).
RUN mkdir -p /tmp/hvaskerder-state && chown -R bun:bun /app /tmp/hvaskerder-state
USER bun

# The collector imports each skill's cli/src by path, so the image holds server/ and skills/. The server has
# its own node_modules and the skills share one (install-skills.ts), production only. Dependencies are installed before the sources are copied
# where a lockfile is enough, so a code change does not reinstall them.
COPY --chown=bun:bun package.json bun.lock ./
COPY --chown=bun:bun server/package.json server/bun.lock server/
RUN cd server && bun install --frozen-lockfile --production
COPY --chown=bun:bun skills/ skills/
COPY --chown=bun:bun server/scripts/install-skills.ts server/scripts/
RUN bun server/scripts/install-skills.ts
COPY --chown=bun:bun server/ server/
# The map data (tiles, fonts, sprites) is a release asset, pinned by tag and SHA-256 in each city's server/cities/<city>/map.json. After the
# COPY, so that a server/map/ on the machine that builds never stands in for the pinned one.
RUN bun server/scripts/get-map.ts

ENV PORT=8080 NODE_ENV=production
EXPOSE 8080
CMD ["bun", "server/src/index.ts"]
