# Scale Lab

**When do extra API workers stop helping?** [Open Scale Lab](https://scale.yablokolabs.com) to explore this question in your browser. Change the traffic, worker count and cache hit rate. Follow the traffic through the diagram and check your prediction against a measured HTTP experiment.

[This project is sponsored by Sandcovery.](https://www.sandcovery.com/)

## Run locally

From the repository root, start the server with Node.js (tested on 22.23.5).

```sh
node server.mjs
```

Open [http://127.0.0.1:4380](http://127.0.0.1:4380). The compiled WebAssembly model and two recorded experiments are included. You can start without an API key or an npm install.

Try **150 requests per second**, **2 workers** and **50% cache hits**. The database receives 75 requests per second and can serve 50. Adding another worker leaves that limit in place. Raise the hit rate to 70% and database demand falls to 45. Now all 150 requests fit.

## Compare prediction and measurement

Each [Sandcovery experiment](public/recording.json) compared one design with a fresh baseline in the same sandbox. Each configuration received 600 requests over four seconds.

| Design | Predicted req/s | Measured req/s | p95 latency | Rejected | Database reads |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 worker, 0% hits (both baselines) | 50 | 49.3 | 170–171 ms | 395 | 205 |
| 2 workers, 50% hits | 125 | 122.6 | 125 ms | 96 | 204 |
| 2 workers, 70% hits | 150 | 149.1 | 51 ms | 0 | 180 |

With two workers, raising the hit rate from 50% to 70% cleared all 96 rejections and cut p95 latency from 125 ms to 51 ms.

- **Recorded mode** opens the 50% experiment by default. From the default settings, select **Try 70% hits**, then **Recorded experiment** to see the second run. Other settings update the prediction and show the default recording as an example.
- **Live mode** uses your current controls. With `SANDCOVERY_API_KEY` already exported in your shell, start or restart `node server.mjs` and run the experiment. The server compares a single worker with no cache against your design at the same traffic rate.

The key stays on the local server. Each live experiment uses [Sandcovery](https://www.sandcovery.com/) vCPU hours. The server checks for a free EC2 route, sends a fixed benchmark and three numbers to a temporary sandbox, then requests deletion. The sandbox has a five-minute lifetime. The server accepts one experiment at a time.

For a public static demo, serve only the contents of `public/` over HTTP or HTTPS. Serve `.wasm` files as `application/wasm`. Visitors can use the model and recorded comparisons without a backend or key.

## How the model works

[Blood](https://blood-lang.org/) compiles [the model](src/main.blood) to WebAssembly. Each API worker takes 10 ms per request and releases its slot before database work. Two database slots each take 40 ms per read. The model uses requests per second for steady-state rates and a fraction for the hit rate.

```text
admitted   = min(incoming, workers × 100)
hits       = admitted × hit rate
db demand  = admitted − hits
throughput = hits + min(db demand, 50)
```

The [benchmark](lib/benchmark.mjs) sends real loopback HTTP requests. Timers represent API and database service times. Cache hits follow a fixed pattern. Each stage can queue four requests before rejecting excess traffic with HTTP 503. Throughput includes the time to finish outstanding work. The p95 is the 95th percentile of successful request times. Scheduling and queueing affect measured results. The measured rates apply only to this teaching model.

## Development

Run the JavaScript syntax checks and the Node.js tests. The test files run one at a time to reduce timing noise in the HTTP benchmark.

```sh
npm run check
npm test
```

GitHub Actions can use a [Sandcovery 2x4 runner](https://www.sandcovery.com/docs/ci) for `npm test` on pushes to `release`. Set the repository variable `SANDCOVERY_CI=true` only after activating Pro or Team and linking the Sandcovery CI app with access to this repository. CI needs no Sandcovery API key. Pull requests, browser tests and pinned build checks always use GitHub-hosted runners.

Run the Playwright tests in recorded mode. On a fresh Linux runner, [CI](.github/workflows/checks.yml) adds `--with-deps` to install Chromium's system dependencies.

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

CI rebuilds `public/model.wasm` and checks that it matches the committed file byte for byte. To reproduce the build on Ubuntu 24.04 x86-64, use Clang 18, [Blood 0.0.26](https://github.com/anomalyco/blood/releases/tag/v0.0.26) and the exact `wasm-ld` bundled with Rust 1.88.0.

```sh
export PATH="$HOME/.cargo/bin:$HOME/.blood/bin:$PATH"
export BLOOD_CC=/usr/bin/clang-18
export BLOOD_RELEASE_CC="$BLOOD_CC"
rustup toolchain install 1.88.0 --profile minimal --no-self-update
export BLOOD_WASM_LD="$(rustc +1.88.0 --print target-libdir)/../bin/gcc-ld/wasm-ld"
npm run build
git diff --exit-code -- public/model.wasm
```

When changing the model, review and commit the rebuilt binary with the source.

## License

[MIT License](./LICENSE) · Copyright © 2026 Yabloko Labs.
