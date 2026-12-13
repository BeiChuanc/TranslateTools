package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const sessionTimeout_folio = 30 * time.Minute
const sessionLimit_folio = 32

// workbench_folio 管理网页资源和独立会话，互斥锁保护会话索引和访问时间。
type workbench_folio struct {
	root_folio     string
	origin_folio   string
	host_folio     string
	static_folio   http.Handler
	mu_folio       sync.Mutex
	sessions_folio map[string]*session_folio
}

// session_folio 保存一个网页会话的临时目录、当前文件和 PDF，同一会话的操作串行执行。
type session_folio struct {
	root_folio   string
	seen_folio   time.Time
	mu_folio     sync.Mutex
	closed_folio bool
	word_folio   *word_folio
	result_folio string
}

// routes_folio 为首页、预览资源和接口建立路由，同时校验主机及写请求来源。
func (workbench_folio *workbench_folio) routes_folio() http.Handler {
	router_folio := http.NewServeMux()
	router_folio.HandleFunc("GET /{$}", workbench_folio.openSession_folio)
	router_folio.HandleFunc("/{token_folio}/{path_folio...}", workbench_folio.serveSession_folio)
	return http.HandlerFunc(func(w_folio http.ResponseWriter, r_folio *http.Request) {
		// 健康检查允许托管平台使用容器内部地址，且不创建文档会话。
		if r_folio.URL.Path == "/healthz" && (r_folio.Method == http.MethodGet || r_folio.Method == http.MethodHead) {
			w_folio.WriteHeader(http.StatusNoContent)
			return
		}
		if !strings.EqualFold(r_folio.Host, workbench_folio.host_folio) {
			http.NotFound(w_folio, r_folio)
			return
		}
		if r_folio.Method == http.MethodPost {
			origin_folio := r_folio.Header.Get("Origin")
			if r_folio.Header.Get("Sec-Fetch-Site") == "cross-site" || origin_folio != "" && origin_folio != workbench_folio.origin_folio {
				http.Error(w_folio, "请求来源无效。", http.StatusForbidden)
				return
			}
		}
		w_folio.Header().Set("Cache-Control", "no-store")
		w_folio.Header().Set("Referrer-Policy", "no-referrer")
		w_folio.Header().Set("X-Content-Type-Options", "nosniff")
		w_folio.Header().Set("X-Frame-Options", "DENY")
		w_folio.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob: data:; font-src 'self' blob: data:; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
		router_folio.ServeHTTP(w_folio, r_folio)
	})
}

// openSession_folio 创建临时目录和随机访问路径。达到会话容量或磁盘不可写时返回错误。
func (workbench_folio *workbench_folio) openSession_folio(w_folio http.ResponseWriter, r_folio *http.Request) {
	if r_folio.Method == http.MethodHead {
		return
	}
	workbench_folio.mu_folio.Lock()
	defer workbench_folio.mu_folio.Unlock()
	if len(workbench_folio.sessions_folio) >= sessionLimit_folio {
		http.Error(w_folio, "工作台会话已满，请稍后打开。", http.StatusServiceUnavailable)
		return
	}
	root_folio, err_folio := os.MkdirTemp(workbench_folio.root_folio, "session-")
	if err_folio != nil {
		http.Error(w_folio, "无法创建工作台会话。", http.StatusInternalServerError)
		return
	}
	secret_folio := make([]byte, 24)
	rand.Read(secret_folio)
	token_folio := hex.EncodeToString(secret_folio)
	workbench_folio.sessions_folio[token_folio] = &session_folio{root_folio: root_folio, seen_folio: time.Now()}
	http.Redirect(w_folio, r_folio, "/"+token_folio+"/", http.StatusSeeOther)
}

// serveSession_folio 验证会话并提供网页资源或执行文档操作。过期时跳回首页或返回 410。
func (workbench_folio *workbench_folio) serveSession_folio(w_folio http.ResponseWriter, r_folio *http.Request) {
	token_folio := r_folio.PathValue("token_folio")
	path_folio := r_folio.PathValue("path_folio")
	workbench_folio.mu_folio.Lock()
	session_folio := workbench_folio.sessions_folio[token_folio]
	if session_folio != nil {
		session_folio.seen_folio = time.Now()
	}
	workbench_folio.mu_folio.Unlock()

	if session_folio == nil {
		if path_folio == "" && r_folio.Method == http.MethodGet {
			http.Redirect(w_folio, r_folio, "/", http.StatusSeeOther)
			return
		}
		sendJSON_folio(w_folio, http.StatusGone, map[string]string{"error": "会话已过期，请刷新页面后重新上传。"})
		return
	}
	if !strings.HasPrefix(path_folio, "api/") {
		http.StripPrefix("/"+token_folio, workbench_folio.static_folio).ServeHTTP(w_folio, r_folio)
		return
	}

	session_folio.mu_folio.Lock()
	defer session_folio.mu_folio.Unlock()
	if session_folio.closed_folio {
		sendJSON_folio(w_folio, http.StatusGone, map[string]string{"error": "会话已过期，请刷新页面后重新上传。"})
		return
	}
	switch r_folio.Method + " " + path_folio {
	case "POST api/upload":
		session_folio.upload_folio(w_folio, r_folio)
	case "POST api/convert":
		session_folio.convert_folio(w_folio, r_folio)
	case "POST api/remove":
		session_folio.remove_folio(w_folio, r_folio)
	case "GET api/original", "HEAD api/original":
		session_folio.original_folio(w_folio, r_folio)
	case "GET api/result", "HEAD api/result":
		session_folio.resultFile_folio(w_folio, r_folio)
	case "GET api/ping":
		w_folio.WriteHeader(http.StatusNoContent)
	case "POST api/exit":
		workbench_folio.mu_folio.Lock()
		delete(workbench_folio.sessions_folio, token_folio)
		workbench_folio.mu_folio.Unlock()
		session_folio.purge_folio()
		w_folio.WriteHeader(http.StatusNoContent)
	default:
		http.NotFound(w_folio, r_folio)
	}
}

// expire_folio 定期删除长时间闲置的会话，正在转换或下载的会话留到后续检查。
func (workbench_folio *workbench_folio) expire_folio(ctx_folio context.Context) {
	ticker_folio := time.NewTicker(time.Minute)
	defer ticker_folio.Stop()
	for {
		select {
		case <-ctx_folio.Done():
			return
		case now_folio := <-ticker_folio.C:
			workbench_folio.mu_folio.Lock()
			for token_folio, session_folio := range workbench_folio.sessions_folio {
				if now_folio.Sub(session_folio.seen_folio) >= sessionTimeout_folio && session_folio.mu_folio.TryLock() {
					delete(workbench_folio.sessions_folio, token_folio)
					session_folio.purge_folio()
					session_folio.mu_folio.Unlock()
				}
			}
			workbench_folio.mu_folio.Unlock()
		}
	}
}

// purge_folio 在持有会话锁时释放文档、关闭会话并移除临时目录。
func (session_folio *session_folio) purge_folio() {
	session_folio.closed_folio = true
	session_folio.word_folio = nil
	session_folio.result_folio = ""
	_ = os.RemoveAll(session_folio.root_folio)
}
