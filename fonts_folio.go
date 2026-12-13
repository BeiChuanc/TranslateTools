package main

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

const bundledOfficePath_folio = "native/libreoffice-headless/libreoffice/LibreOfficeDev.app/Contents"

// prepareOfficeFonts_folio 为 macOS 内置无窗口引擎添加系统和用户字体目录。
// 其他引擎沿用自己的配置并返回空路径，写入失败时返回中文错误。
func prepareOfficeFonts_folio(executable_folio, profile_folio string) (string, error) {
	if runtime.GOOS != "darwin" {
		return "", nil
	}
	var bundledFonts_folio string
	switch {
	case strings.HasSuffix(executable_folio, "/dependencies/bin/override/soffice"):
		root_folio := filepath.Join(filepath.Dir(executable_folio), "../..")
		bundledFonts_folio = filepath.Join(root_folio, bundledOfficePath_folio, "Resources/fonts/truetype")
	case strings.HasSuffix(executable_folio, "/"+bundledOfficePath_folio+"/MacOS/soffice"):
		bundledFonts_folio = filepath.Join(filepath.Dir(executable_folio), "../Resources/fonts/truetype")
	default:
		return "", nil
	}

	dirs_folio := []string{"/System/Library/Fonts", "/System/Library/Fonts/Supplemental", "/Library/Fonts"}
	if home_folio, err_folio := os.UserHomeDir(); err_folio == nil {
		dirs_folio = append(dirs_folio, filepath.Join(home_folio, "Library/Fonts"))
	}
	dirs_folio = append(dirs_folio, bundledFonts_folio)
	cache_folio := filepath.Join(profile_folio, "font-cache")
	if userCache_folio, err_folio := os.UserCacheDir(); err_folio == nil {
		cache_folio = filepath.Join(userCache_folio, "FolioWeb", "font-cache")
	}

	escape_folio := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")
	var config_folio strings.Builder
	config_folio.WriteString("<?xml version=\"1.0\"?>\n<!DOCTYPE fontconfig SYSTEM \"urn:fontconfig:fonts.dtd\">\n<fontconfig>\n")
	for _, dir_folio := range dirs_folio {
		config_folio.WriteString("  <dir>" + escape_folio.Replace(dir_folio) + "</dir>\n")
	}
	config_folio.WriteString("  <cachedir>" + escape_folio.Replace(cache_folio) + "</cachedir>\n")
	config_folio.WriteString(`  <alias><family>sans-serif</family><prefer><family>Helvetica</family><family>Hiragino Sans GB</family></prefer></alias>
  <alias><family>serif</family><prefer><family>Times New Roman</family><family>Songti SC</family></prefer></alias>
</fontconfig>
`)
	path_folio := filepath.Join(profile_folio, "fonts.conf")
	if err_folio := os.WriteFile(path_folio, []byte(config_folio.String()), 0600); err_folio != nil {
		return "", errors.New("无法创建转换引擎的字体配置。")
	}
	return path_folio, nil
}
