FROM golang:1.26-trixie AS build
WORKDIR /src
COPY go.mod ./
COPY server/*_folio.go ./server/
COPY web/ ./web/
RUN CGO_ENABLED=0 go build -trimpath -o /out/translate-tools ./server

FROM debian:trixie-slim
# 一并安装中文与常见西文字体，供转换引擎替换缺失的字形。
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        fontconfig fonts-liberation fonts-noto-cjk libreoffice-writer-nogui \
    && rm -rf /var/lib/apt/lists/* \
    && fc-cache -f \
    && useradd --system --create-home --user-group folio
COPY --from=build /out/translate-tools /usr/local/bin/translate-tools
ENV HOME=/home/folio
USER folio
EXPOSE 8765
CMD ["/bin/sh", "-c", "exec translate-tools -listen 0.0.0.0:${PORT:-8765} -origin \"${FOLIO_ORIGIN:-${RENDER_EXTERNAL_URL:-http://127.0.0.1:8765}}\" \"$@\"", "translate-tools"]
