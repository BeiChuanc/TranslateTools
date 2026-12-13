package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"syscall"
	"time"
)

//go:embed web
var assets_folio embed.FS

// main 读取监听地址并启动中文版网页，收到退出信号后清理临时文档。
func main() {
	listen_folio := flag.String("listen", "127.0.0.1:8765", "网页服务监听地址")
	origin_folio := flag.String("origin", "", "反向代理或局域网使用的完整访问地址")
	flag.Parse()

	if err_folio := run_folio(*listen_folio, *origin_folio); err_folio != nil {
		fmt.Fprintln(os.Stderr, err_folio)
		os.Exit(1)
	}
}

// run_folio 启动网页及会话管理，返回启动、监听或关闭过程中发生的错误。
func run_folio(listen_folio, origin_folio string) error {
	if _, err_folio := findOffice_folio(); err_folio != nil {
		return err_folio
	}
	listener_folio, err_folio := net.Listen("tcp", listen_folio)
	if err_folio != nil {
		return fmt.Errorf("无法监听 %s。请检查地址或更换端口。", listen_folio)
	}
	defer listener_folio.Close()

	if origin_folio == "" {
		origin_folio = "http://" + listener_folio.Addr().String()
	}
	address_folio, err_folio := url.Parse(origin_folio)
	if err_folio != nil || address_folio.Hostname() == "" || address_folio.User != nil ||
		(address_folio.Scheme != "https" && address_folio.Scheme != "http") ||
		(address_folio.Path != "" && address_folio.Path != "/") || address_folio.RawQuery != "" || address_folio.Fragment != "" {
		return errors.New("访问地址必须包含 http 或 https，并指向网站根目录。")
	}
	address_folio.Path = ""
	if ip_folio := net.ParseIP(address_folio.Hostname()); ip_folio != nil && ip_folio.IsUnspecified() {
		return errors.New("监听所有网卡时，请用 -origin 指定浏览器实际访问的地址。")
	}

	web_folio, err_folio := fs.Sub(assets_folio, "web")
	if err_folio != nil {
		return errors.New("无法加载工作台界面。")
	}
	_ = mime.AddExtensionType(".mjs", "text/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".wasm", "application/wasm")

	root_folio, err_folio := os.MkdirTemp("", "FolioWeb-")
	if err_folio != nil {
		return errors.New("无法创建网页工作台的临时目录。")
	}
	defer os.RemoveAll(root_folio)

	workbench_folio := &workbench_folio{
		root_folio: root_folio, origin_folio: address_folio.String(), host_folio: address_folio.Host,
		static_folio: http.FileServerFS(web_folio), sessions_folio: make(map[string]*session_folio),
	}

	context_folio, stop_folio := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop_folio()
	server_folio := &http.Server{
		Handler: workbench_folio.routes_folio(), ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout: 2 * time.Minute, WriteTimeout: 6 * time.Minute, IdleTimeout: 30 * time.Second,
		BaseContext: func(_ net.Listener) context.Context { return context_folio },
	}
	go workbench_folio.expire_folio(context_folio)
	result_folio := make(chan error, 1)
	go func() { result_folio <- server_folio.Serve(listener_folio) }()
	fmt.Printf("文档转换台已启动，请访问 %s/\n", address_folio)
	select {
	case err_folio := <-result_folio:
		if !errors.Is(err_folio, http.ErrServerClosed) {
			return errors.New("网页工作台意外停止。")
		}
		return nil
	case <-context_folio.Done():
		shutdown_folio, cancel_folio := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel_folio()
		if err_folio := server_folio.Shutdown(shutdown_folio); err_folio != nil {
			_ = server_folio.Close()
			return errors.New("网页工作台关闭超时。")
		}
		return nil
	}
}
