FROM denoland/deno:2.6.7
WORKDIR /usr/src/app
RUN apt-get update -y && apt-get install openssl -y
COPY . .
RUN deno install --allow-scripts
RUN deno run --allow-all npm:prisma generate
# "manual" keeps Deno from installing packages into node_modules at start
CMD ["deno", "run", "--node-modules-dir=manual", "--allow-all", "./src/index.ts"]
