package main

import (
	"encoding/json"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const maxWordSize_folio = 100 << 20

// word_folio 保存源文件路径和用于展示的原始名称。
type word_folio struct {
	dir_folio     string
	file_folio    string
	preview_folio string
	name_folio    string
	size_folio    int64
}

// upload_folio 接收一份 Word 文件，先生成独立的原文预览再更新当前文档。
func (session_folio *session_folio) upload_folio(w_folio http.ResponseWriter, r_folio *http.Request) {
	r_folio.Body = http.MaxBytesReader(w_folio, r_folio.Body, maxWordSize_folio+65536)
	multipart_folio, err_folio := r_folio.MultipartReader()
	if err_folio != nil {
		sendError_folio(w_folio, "请选择一个 Word 文件。")
		return
	}
	part_folio, err_folio := multipart_folio.NextPart()
	if err_folio != nil || part_folio.FormName() != "word" {
		sendError_folio(w_folio, "请选择一个 Word 文件。")
		return
	}
	defer part_folio.Close()
	name_folio := filepath.Base(strings.ReplaceAll(part_folio.FileName(), "\\", "/"))
	ext_folio := strings.ToLower(filepath.Ext(name_folio))
	if ext_folio != ".doc" && ext_folio != ".docx" {
		sendError_folio(w_folio, "请选择一个 .doc 或 .docx 文件。")
		return
	}

	dir_folio, err_folio := os.MkdirTemp(session_folio.root_folio, "word-")
	if err_folio != nil {
		sendError_folio(w_folio, "无法创建预览目录。")
		return
	}
	accepted_folio := false
	defer func() {
		if !accepted_folio {
			_ = os.RemoveAll(dir_folio)
		}
	}()
	path_folio := filepath.Join(dir_folio, "word"+ext_folio)
	file_folio, err_folio := os.Create(path_folio)
	if err_folio != nil {
		sendError_folio(w_folio, "无法读取此文件。")
		return
	}
	size_folio, err_folio := io.Copy(file_folio, io.LimitReader(part_folio, maxWordSize_folio+1))
	closeErr_folio := file_folio.Close()
	if size_folio > maxWordSize_folio {
		sendError_folio(w_folio, "请选择不超过 100 MB 的文件。")
		return
	}
	if err_folio != nil || closeErr_folio != nil || !inspectWord_folio(path_folio) {
		sendError_folio(w_folio, "Word 文件无法读取，请确认文件完整且无需密码打开。")
		return
	}
	if _, err_folio := multipart_folio.NextPart(); err_folio != io.EOF {
		sendError_folio(w_folio, "请每次选择一个 Word 文件。")
		return
	}
	preview_folio, err_folio := export_folio(r_folio.Context(), path_folio, dir_folio, false)
	if err_folio != nil {
		sendError_folio(w_folio, err_folio.Error())
		return
	}
	session_folio.clear_folio()
	session_folio.word_folio = &word_folio{dir_folio, path_folio, preview_folio, name_folio, size_folio}
	accepted_folio = true
	sendJSON_folio(w_folio, http.StatusOK, map[string]any{"name": name_folio, "size": size_folio})
}

// convert_folio 根据所选权限创建或复用 PDF，并保持校验后的结果供预览和保存。
func (session_folio *session_folio) convert_folio(w_folio http.ResponseWriter, r_folio *http.Request) {
	if session_folio.word_folio == nil {
		sendError_folio(w_folio, "请先选择 Word 文件。")
		return
	}
	var permission_folio struct {
		Restricted_folio *bool `json:"restricted"`
	}
	r_folio.Body = http.MaxBytesReader(w_folio, r_folio.Body, 1024)
	if err_folio := json.NewDecoder(r_folio.Body).Decode(&permission_folio); err_folio != nil || permission_folio.Restricted_folio == nil {
		sendError_folio(w_folio, "请选择有效的 PDF 编辑权限。")
		return
	}
	word_folio := session_folio.word_folio
	if !*permission_folio.Restricted_folio {
		session_folio.result_folio = word_folio.preview_folio
		sendJSON_folio(w_folio, http.StatusOK, map[string]bool{"restricted": false})
		return
	}

	folder_folio := filepath.Join(word_folio.dir_folio, "restricted")
	path_folio := filepath.Join(folder_folio, "word.pdf")
	if validatePDF_folio(path_folio, true) == nil {
		session_folio.result_folio = path_folio
		sendJSON_folio(w_folio, http.StatusOK, map[string]bool{"restricted": true})
		return
	}
	_ = os.RemoveAll(folder_folio)
	if err_folio := os.Mkdir(folder_folio, 0700); err_folio != nil {
		sendError_folio(w_folio, "无法创建转换目录。")
		return
	}
	path_folio, err_folio := export_folio(r_folio.Context(), word_folio.file_folio, folder_folio, true)
	if err_folio != nil {
		_ = os.RemoveAll(folder_folio)
		sendError_folio(w_folio, err_folio.Error())
		return
	}
	session_folio.result_folio = path_folio
	sendJSON_folio(w_folio, http.StatusOK, map[string]bool{"restricted": true})
}

// original_folio 读取当前 Word 对应的预览 PDF。
func (session_folio *session_folio) original_folio(w_folio http.ResponseWriter, r_folio *http.Request) {
	if session_folio.word_folio == nil {
		http.NotFound(w_folio, r_folio)
		return
	}
	servePDF_folio(w_folio, r_folio, session_folio.word_folio.preview_folio, "")
}

// resultFile_folio 根据请求返回 PDF 预览或使用原始文件名触发下载。
func (session_folio *session_folio) resultFile_folio(w_folio http.ResponseWriter, r_folio *http.Request) {
	if session_folio.result_folio == "" {
		http.NotFound(w_folio, r_folio)
		return
	}
	name_folio := ""
	if r_folio.URL.Query().Get("download") == "1" {
		original_folio := session_folio.word_folio.name_folio
		name_folio = strings.TrimSuffix(original_folio, filepath.Ext(original_folio)) + ".pdf"
	}
	servePDF_folio(w_folio, r_folio, session_folio.result_folio, name_folio)
}

// servePDF_folio 以 PDF 提供 path_folio，download_folio 非空时用作文件名。
func servePDF_folio(w_folio http.ResponseWriter, r_folio *http.Request, path_folio, download_folio string) {
	w_folio.Header().Set("Content-Type", "application/pdf")
	if download_folio != "" {
		w_folio.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": download_folio}))
	}
	http.ServeFile(w_folio, r_folio, path_folio)
}

// remove_folio 清除用户选择的临时副本，返回无内容状态。
func (session_folio *session_folio) remove_folio(w_folio http.ResponseWriter, _ *http.Request) {
	session_folio.clear_folio()
	w_folio.WriteHeader(http.StatusNoContent)
}

// clear_folio 在持有会话锁时移除导入和转换状态。
func (session_folio *session_folio) clear_folio() {
	if session_folio.word_folio != nil {
		_ = os.RemoveAll(session_folio.word_folio.dir_folio)
	}
	session_folio.word_folio = nil
	session_folio.result_folio = ""
}

// sendError_folio 发送可在界面中展示的中文错误。
func sendError_folio(w_folio http.ResponseWriter, message_folio string) {
	sendJSON_folio(w_folio, http.StatusUnprocessableEntity, map[string]string{"error": message_folio})
}

// sendJSON_folio 写入状态码与结构化响应。
func sendJSON_folio(w_folio http.ResponseWriter, status_folio int, value_folio any) {
	w_folio.Header().Set("Content-Type", "application/json; charset=utf-8")
	w_folio.WriteHeader(status_folio)
	if err_folio := json.NewEncoder(w_folio).Encode(value_folio); err_folio != nil {
		log.Print("无法写入网页响应。")
	}
}
