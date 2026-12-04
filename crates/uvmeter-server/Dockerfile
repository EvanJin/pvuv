# Uvmeter backend 生产镜像（Railway 按它构建，见仓库根的 railway.json）。
#
# 构建上下文是仓库根（要带上 Cargo.toml / Cargo.lock 与 crates/）：
#   docker build -f crates/uvmeter-server/Dockerfile .      （或 make backend-image）
#
# 三阶段（cargo-chef）：依赖层只在 Cargo.toml / Cargo.lock 变化时重编，改业务代码只重编本仓的 crate。
# 运行镜像是 distroless（只有 glibc 与 CA 证书，没有 shell），里面只有一个二进制 /app/uvmeter。
# 迁移是 Rust 代码（crates/uvmeter-server/src/migration，sea-orm-migration），编进二进制，运行时不依赖任何文件。

# ---------- plan：算出依赖清单 ----------
FROM lukemathwalker/cargo-chef:latest-rust-1-bookworm AS chef
WORKDIR /app

FROM chef AS planner
COPY Cargo.toml Cargo.lock ./
COPY crates crates
RUN cargo chef prepare --recipe-path recipe.json

# ---------- build：先编依赖（可缓存），再编本仓 ----------
FROM chef AS build
COPY --from=planner /app/recipe.json recipe.json
RUN cargo chef cook --release --recipe-path recipe.json -p uvmeter-server
COPY Cargo.toml Cargo.lock ./
COPY crates crates
RUN cargo build --release -p uvmeter-server --bin uvmeter

# ---------- runtime ----------
# cc-debian12：带 glibc 与 libgcc（Rust 默认目标需要），CA 证书给出站 HTTPS（Cloudflare API、Google、Supabase TLS）。
FROM gcr.io/distroless/cc-debian12:nonroot
WORKDIR /app
COPY --from=build /app/target/release/uvmeter /app/uvmeter

# Railway 会注入 PORT，AppConfig 读它（UVMETER_SERVER__LISTEN 优先）；这里给不注入时的缺省，与 dev 一致。
ENV PORT=15200
ENV RUST_LOG=info,sqlx=warn,sea_orm=warn,sea_orm_migration=info
# 线上日志一行一个 JSON（照 meme 生产的 pino 输出，Railway 按 level 分级、按字段检索）；开发镜像不设，缺省是带颜色的人读格式。
# 见 uvmeter-infra 的 logging.rs。
ENV UVMETER_LOG__FORMAT=json
EXPOSE 15200

# 缺省角色 all：serve + consume（含分区巡检）同一个进程，单实例部署。量大时拆成两个 Railway 服务，各自覆盖启动命令。
ENTRYPOINT ["/app/uvmeter"]
CMD ["all"]
