// Package version 是 Mook 版本号的唯一来源。
//
// 发版构建（release.yml / docker-build.yml 在 v* 标签上）通过
//
//	go build -ldflags "-X mook/version.Version=0.4.7"
//
// 注入标签对应的版本号；本地 / 源码构建不注入时使用下面的默认值。
// 前端不再写死版本号，统一通过 GET /api/version 读取。
package version

import (
	"strconv"
	"strings"
)

// Version 当前版本号（不带 v 前缀）。发版时由 CI 用标签覆盖。
var Version = "0.4.6"

// Current 返回归一化后的当前版本号（去掉 v 前缀与首尾空白）。
func Current() string {
	return Normalize(Version)
}

// Normalize 去掉版本号的 v 前缀与首尾空白："v0.4.6" → "0.4.6"。
func Normalize(v string) string {
	v = strings.TrimSpace(v)
	v = strings.TrimPrefix(v, "v")
	v = strings.TrimPrefix(v, "V")
	return v
}

// parse 把 "0.4.6" 解析成 [0 4 6]。预发布 / 构建后缀（-rc1、+sha）会被忽略。
// 任何一段不是数字都视为无法解析（例如 "dev"），返回 false。
func parse(v string) ([]int, bool) {
	v = Normalize(v)
	if i := strings.IndexAny(v, "-+"); i >= 0 {
		v = v[:i]
	}
	if v == "" {
		return nil, false
	}
	parts := strings.Split(v, ".")
	out := make([]int, 0, len(parts))
	for _, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return nil, false
		}
		out = append(out, n)
	}
	return out, true
}

// IsNewer 判断 latest 是否比 current 新。
// 任一版本号无法解析（如开发构建的 "dev"）时返回 false —— 宁可不提示，也不误报。
func IsNewer(latest, current string) bool {
	a, ok1 := parse(latest)
	b, ok2 := parse(current)
	if !ok1 || !ok2 {
		return false
	}
	for i := 0; i < len(a) || i < len(b); i++ {
		var x, y int
		if i < len(a) {
			x = a[i]
		}
		if i < len(b) {
			y = b[i]
		}
		if x != y {
			return x > y
		}
	}
	return false
}
