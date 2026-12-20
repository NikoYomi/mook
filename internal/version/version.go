// Package version holds the application version.
package version

// Version is the Mook release version. Keep in sync with frontend/package.json,
// mcp/package.json, fnos/manifest and docker/docker-compose.yml.
// Release builds override it at link time:
//
//	-ldflags "-X mook/internal/version.Version=0.5.1"
var Version = "0.6.0"
