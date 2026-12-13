package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var conversionSlots_folio = make(chan struct{}, 2)

const profileSettings_folio = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
  <item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
  <item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>0</value></prop><prop oor:name="Field" oor:op="fuse"><value>false</value></prop></item>
</oor:items>`

// findOffice_folio 查找 LibreOffice 可执行文件，允许使用 FOLIO_SOFFICE 指定路径。
func findOffice_folio() (string, error) {
	if configured_folio := os.Getenv("FOLIO_SOFFICE"); configured_folio != "" {
		if executable_folio, err_folio := exec.LookPath(configured_folio); err_folio == nil {
			return executable_folio, nil
		}
		return "", errors.New("FOLIO_SOFFICE 指定的转换引擎无法启动。")
	}
	home_folio, _ := os.UserHomeDir()
	for _, candidate_folio := range []string{
		"/Applications/LibreOffice.app/Contents/MacOS/soffice",
		filepath.Join(home_folio, "Applications/LibreOffice.app/Contents/MacOS/soffice"),
		"soffice",
		filepath.Join(home_folio, ".cache/codex-runtimes/codex-primary-runtime/dependencies/bin/override/soffice"),
	} {
		if executable_folio, err_folio := exec.LookPath(candidate_folio); err_folio == nil {
			return executable_folio, nil
		}
	}
	return "", errors.New("请在运行网页的电脑上安装 LibreOffice。")
}

// inspectWord_folio 检查 path_folio 的扩展名和基本文件结构，返回该文件能否作为 Word 文档读取。
func inspectWord_folio(path_folio string) bool {
	if filepath.Ext(path_folio) == ".docx" {
		archive_folio, err_folio := zip.OpenReader(path_folio)
		if err_folio != nil {
			return false
		}
		defer archive_folio.Close()
		for _, entry_folio := range archive_folio.File {
			if entry_folio.Name == "word/document.xml" {
				return true
			}
		}
		return false
	}
	file_folio, err_folio := os.Open(path_folio)
	if err_folio != nil {
		return false
	}
	defer file_folio.Close()
	header_folio := make([]byte, 8)
	if _, err_folio := file_folio.Read(header_folio); err_folio != nil {
		return false
	}
	compound_folio := []byte{0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1}
	return bytes.Equal(header_folio, compound_folio) ||
		bytes.HasPrefix(header_folio, []byte("{\\rtf")) ||
		bytes.HasPrefix(header_folio, []byte{0xdb, 0xa5}) ||
		bytes.HasPrefix(header_folio, []byte{0x31, 0xbe})
}

// export_folio 在 folder_folio 中转换 source_folio，并按 restricted_folio 校验输出权限。
func export_folio(ctx_folio context.Context, source_folio, folder_folio string, restricted_folio bool) (string, error) {
	executable_folio, err_folio := findOffice_folio()
	if err_folio != nil {
		return "", err_folio
	}
	profile_folio := filepath.Join(folder_folio, "profile")
	settings_folio := filepath.Join(profile_folio, "user")
	if err_folio := os.MkdirAll(settings_folio, 0700); err_folio != nil {
		return "", errors.New("无法创建转换目录。")
	}
	defer os.RemoveAll(profile_folio)
	if err_folio := os.WriteFile(filepath.Join(settings_folio, "registrymodifications.xcu"), []byte(profileSettings_folio), 0600); err_folio != nil {
		return "", errors.New("无法保存转换配置。")
	}

	profileURL_folio := url.URL{Scheme: "file", Path: filepath.ToSlash(profile_folio)}
	filter_folio := "pdf:writer_pdf_Export"
	if restricted_folio {
		filter_folio += ":" + permissionOptions_folio()
	}

	select {
	case conversionSlots_folio <- struct{}{}:
		defer func() { <-conversionSlots_folio }()
	case <-ctx_folio.Done():
		return "", errors.New("转换请求已取消。")
	default:
		return "", errors.New("转换任务较多，请稍后重试。")
	}

	conversion_folio, cancel_folio := context.WithTimeout(ctx_folio, 180*time.Second)
	defer cancel_folio()
	command_folio := exec.CommandContext(conversion_folio, executable_folio,
		"-env:UserInstallation="+profileURL_folio.String(), "--headless", "--nologo",
		"--nodefault", "--norestore", "--convert-to", filter_folio, "--outdir", folder_folio, source_folio)
	command_folio.Dir = folder_folio
	fonts_folio, err_folio := prepareOfficeFonts_folio(executable_folio, profile_folio)
	if err_folio != nil {
		return "", err_folio
	}
	if fonts_folio != "" {
		command_folio.Env = append(command_folio.Environ(), "FONTCONFIG_FILE="+fonts_folio)
	}
	if err_folio := command_folio.Run(); err_folio != nil {
		if errors.Is(conversion_folio.Err(), context.DeadlineExceeded) {
			return "", errors.New("转换超时，请在 Word 中另存后重试。")
		}
		if conversion_folio.Err() == nil {
			var execution_folio *exec.ExitError
			if !errors.As(err_folio, &execution_folio) {
				return "", errors.New("无法启动转换引擎，请检查 LibreOffice 是否可用。")
			}
		}
		return "", errors.New("转换失败，请确认 Word 文件可以直接打开。")
	}
	base_folio := strings.TrimSuffix(filepath.Base(source_folio), filepath.Ext(source_folio))
	output_folio := filepath.Join(folder_folio, base_folio+".pdf")
	if err_folio := validatePDF_folio(output_folio, restricted_folio); err_folio != nil {
		return "", err_folio
	}
	return output_folio, nil
}

// permissionOptions_folio 返回无打开密码且禁止修改的导出参数。
func permissionOptions_folio() string {
	password_folio := make([]byte, 16)
	rand.Read(password_folio)
	filter_folio := map[string]map[string]string{
		"RestrictPermissions":    {"type": "boolean", "value": "true"},
		"PermissionPassword":     {"type": "string", "value": hex.EncodeToString(password_folio)},
		"Changes":                {"type": "long", "value": "0"},
		"Printing":               {"type": "long", "value": "2"},
		"EnableCopyingOfContent": {"type": "boolean", "value": "true"},
	}
	data_folio, _ := json.Marshal(filter_folio)
	return string(data_folio)
}

var encryptRef_folio = regexp.MustCompile(`/Encrypt\s+(\d+)\s+(\d+)\s+R\b`)
var permissions_folio = regexp.MustCompile(`/P\s+(-?\d+)\b`)

// validatePDF_folio 核对生成文件的 PDF 头、加密字典和编辑权限位。
func validatePDF_folio(path_folio string, restricted_folio bool) error {
	bytes_folio, err_folio := os.ReadFile(path_folio)
	if err_folio != nil || !bytes.HasPrefix(bytes_folio, []byte("%PDF-")) {
		return errors.New("未生成可读的 PDF，请确认 Word 文件完整且无需密码打开。")
	}
	trailer_folio := bytes.LastIndex(bytes_folio, []byte("trailer"))
	if trailer_folio < 0 {
		return errors.New("无法读取生成的 PDF。")
	}
	ref_folio := encryptRef_folio.FindSubmatch(bytes_folio[trailer_folio:])
	if !restricted_folio && ref_folio == nil {
		return nil
	}
	if restricted_folio && ref_folio != nil {
		object_folio := regexp.MustCompile(`(?:^|[\r\n])` + string(ref_folio[1]) + `\s+` + string(ref_folio[2]) + `\s+obj\b([\s\S]*?)\bendobj\b`)
		match_folio := object_folio.FindSubmatch(bytes_folio)
		if match_folio != nil {
			flags_folio := permissions_folio.FindSubmatch(match_folio[1])
			if flags_folio != nil {
				value_folio, parseErr_folio := strconv.ParseInt(string(flags_folio[1]), 10, 32)
				const edits_folio = (1 << 3) | (1 << 5) | (1 << 8) | (1 << 10)
				if parseErr_folio == nil && value_folio&edits_folio == 0 {
					return nil
				}
			}
		}
	}
	return errors.New("无法按所选编辑权限生成 PDF。")
}
