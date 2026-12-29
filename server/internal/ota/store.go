package ota

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	maxZipExtractBytes = 150 * 1024 * 1024 // 150 MB safety cap per OTA bundle
	maxZipFileCount    = 2000
)

var safeSegmentRe = regexp.MustCompile(`^[a-zA-Z0-9._-]+$`)

// ExpoExportMetadata mirrors the metadata.json emitted by `npx expo export`.
type ExpoExportMetadata struct {
	Version      int                                 `json:"version"`
	Bundler      string                              `json:"bundler"`
	FileMetadata map[string]ExpoPlatformFileMetadata `json:"fileMetadata"`
}

type ExpoPlatformFileMetadata struct {
	Bundle string             `json:"bundle"`
	Assets []ExpoExportedFile `json:"assets"`
}

type ExpoExportedFile struct {
	Path string `json:"path"`
	Ext  string `json:"ext"`
}

// Manifest follows the Expo Updates v1 manifest schema.
type Manifest struct {
	ID             string          `json:"id"`
	CreatedAt      string          `json:"createdAt"`
	RuntimeVersion string          `json:"runtimeVersion"`
	LaunchAsset    ManifestAsset   `json:"launchAsset"`
	Assets         []ManifestAsset `json:"assets"`
	Metadata       map[string]any  `json:"metadata"`
	Extra          map[string]any  `json:"extra"`
}

type ManifestAsset struct {
	Hash          string `json:"hash"`
	Key           string `json:"key"`
	FileExtension string `json:"fileExtension,omitempty"`
	ContentType   string `json:"contentType"`
	URL           string `json:"url"`
}

type ReleaseInfo struct {
	RuntimeVersion string `json:"runtimeVersion"`
	ReleaseID      string `json:"releaseId"`
	CreatedAt      string `json:"createdAt"`
	Platforms      []string `json:"platforms"`
}

type Store struct {
	mu      sync.RWMutex
	rootDir string
}

func NewStore(dataDir string) (*Store, error) {
	root := filepath.Join(dataDir, "ota")
	if err := os.MkdirAll(root, 0o755); err != nil {
		return nil, fmt.Errorf("gagal membuat direktori OTA: %w", err)
	}
	return &Store{rootDir: root}, nil
}

func validateSegment(name string) error {
	if name == "" || name == "." || name == ".." || !safeSegmentRe.MatchString(name) {
		return fmt.Errorf("segmen path tidak valid: %q", name)
	}
	return nil
}

// PublishZip extracts an `expo export` zip archive into a new immutable release folder
// and atomically updates the active pointer for the given runtimeVersion.
func (s *Store) PublishZip(runtimeVersion string, zipReader *zip.Reader) (ReleaseInfo, error) {
	if err := validateSegment(runtimeVersion); err != nil {
		return ReleaseInfo{}, fmt.Errorf("runtimeVersion tidak valid: %w", err)
	}
	if len(zipReader.File) == 0 || len(zipReader.File) > maxZipFileCount {
		return ReleaseInfo{}, errors.New("jumlah file di dalam arsip OTA tidak valid")
	}

	releaseID := fmt.Sprintf("rel-%d", time.Now().UTC().UnixNano())
	runtimeDir := filepath.Join(s.rootDir, runtimeVersion)
	releaseDir := filepath.Join(runtimeDir, releaseID)

	if err := os.MkdirAll(releaseDir, 0o755); err != nil {
		return ReleaseInfo{}, fmt.Errorf("gagal membuat folder rilis: %w", err)
	}

	cleanup := true
	defer func() {
		if cleanup {
			_ = os.RemoveAll(releaseDir)
		}
	}()

	var totalBytes int64
	for _, f := range zipReader.File {
		relPath := filepath.Clean(strings.TrimPrefix(f.Name, "/"))
		if relPath == "." || strings.HasPrefix(relPath, "..") || filepath.IsAbs(relPath) {
			return ReleaseInfo{}, fmt.Errorf("zip slip terdeteksi pada entry: %s", f.Name)
		}
		targetPath := filepath.Join(releaseDir, relPath)
		if !strings.HasPrefix(targetPath, releaseDir+string(os.PathSeparator)) && targetPath != releaseDir {
			return ReleaseInfo{}, fmt.Errorf("path keluar dari direktori target: %s", f.Name)
		}

		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(targetPath, 0o755); err != nil {
				return ReleaseInfo{}, err
			}
			continue
		}

		if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
			return ReleaseInfo{}, err
		}

		rc, err := f.Open()
		if err != nil {
			return ReleaseInfo{}, err
		}
		out, err := os.OpenFile(targetPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
		if err != nil {
			_ = rc.Close()
			return ReleaseInfo{}, err
		}

		written, copyErr := io.Copy(out, io.LimitReader(rc, maxZipExtractBytes-totalBytes+1))
		closeErr := out.Close()
		_ = rc.Close()
		if copyErr != nil {
			return ReleaseInfo{}, copyErr
		}
		if closeErr != nil {
			return ReleaseInfo{}, closeErr
		}
		totalBytes += written
		if totalBytes > maxZipExtractBytes {
			return ReleaseInfo{}, errors.New("ukuran arsip OTA melebihi batas 150 MB")
		}
	}

	meta, err := readExportMetadata(releaseDir)
	if err != nil {
		return ReleaseInfo{}, fmt.Errorf("metadata.json tidak valid: %w", err)
	}

	platforms := make([]string, 0, len(meta.FileMetadata))
	for p := range meta.FileMetadata {
		platforms = append(platforms, p)
	}
	sort.Strings(platforms)
	if len(platforms) == 0 {
		return ReleaseInfo{}, errors.New("metadata.json tidak memiliki platform apa pun")
	}

	createdAt := time.Now().UTC().Format(time.RFC3339)
	info := ReleaseInfo{
		RuntimeVersion: runtimeVersion,
		ReleaseID:      releaseID,
		CreatedAt:      createdAt,
		Platforms:      platforms,
	}

	infoBytes, _ := json.MarshalIndent(info, "", "  ")
	if err := os.WriteFile(filepath.Join(releaseDir, "release-info.json"), infoBytes, 0o644); err != nil {
		return ReleaseInfo{}, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	currentFile := filepath.Join(runtimeDir, "current.txt")
	if err := os.WriteFile(currentFile, []byte(releaseID), 0o644); err != nil {
		return ReleaseInfo{}, err
	}

	cleanup = false
	return info, nil
}

// BuildManifest builds the Expo Updates v1 manifest for the active release of runtimeVersion+platform.
func (s *Store) BuildManifest(runtimeVersion, platform, publicBaseURL string) (*Manifest, error) {
	if err := validateSegment(runtimeVersion); err != nil {
		return nil, err
	}
	if err := validateSegment(platform); err != nil {
		return nil, err
	}

	s.mu.RLock()
	currentBytes, err := os.ReadFile(filepath.Join(s.rootDir, runtimeVersion, "current.txt"))
	s.mu.RUnlock()
	if err != nil {
		return nil, os.ErrNotExist
	}
	releaseID := strings.TrimSpace(string(currentBytes))
	if err := validateSegment(releaseID); err != nil {
		return nil, os.ErrNotExist
	}

	releaseDir := filepath.Join(s.rootDir, runtimeVersion, releaseID)
	meta, err := readExportMetadata(releaseDir)
	if err != nil {
		return nil, err
	}

	platformMeta, ok := meta.FileMetadata[platform]
	if !ok || platformMeta.Bundle == "" {
		return nil, os.ErrNotExist
	}

	createdAt := time.Now().UTC().Format(time.RFC3339)
	if rawInfo, err := os.ReadFile(filepath.Join(releaseDir, "release-info.json")); err == nil {
		var info ReleaseInfo
		if json.Unmarshal(rawInfo, &info) == nil && info.CreatedAt != "" {
			createdAt = info.CreatedAt
		}
	}

	baseURL := strings.TrimRight(publicBaseURL, "/")
	bundleAsset, bundleHashBytes, err := buildAssetMetadata(
		releaseDir,
		platformMeta.Bundle,
		"bundle",
		"application/javascript",
		baseURL,
		runtimeVersion,
		releaseID,
	)
	if err != nil {
		return nil, fmt.Errorf("bundle tidak ditemukan: %w", err)
	}

	assets := make([]ManifestAsset, 0, len(platformMeta.Assets))
	for _, item := range platformMeta.Assets {
		ct := contentTypeForExt(item.Ext)
		asset, _, err := buildAssetMetadata(
			releaseDir,
			item.Path,
			item.Ext,
			ct,
			baseURL,
			runtimeVersion,
			releaseID,
		)
		if err != nil {
			continue
		}
		assets = append(assets, asset)
	}

	return &Manifest{
		ID:             uuidFromHash(bundleHashBytes),
		CreatedAt:      createdAt,
		RuntimeVersion: runtimeVersion,
		LaunchAsset:    bundleAsset,
		Assets:         assets,
		Metadata:       map[string]any{},
		Extra: map[string]any{
			"expoClient": map[string]any{
				"name":    "Sosmed Saver",
				"slug":    "sosmed-saver",
				"version": runtimeVersion,
			},
		},
	}, nil
}

// ResolveAssetPath safely resolves an asset path inside a release directory.
func (s *Store) ResolveAssetPath(runtimeVersion, releaseID, assetRelPath string) (string, error) {
	if err := validateSegment(runtimeVersion); err != nil {
		return "", err
	}
	if err := validateSegment(releaseID); err != nil {
		return "", err
	}
	cleanRel := filepath.Clean(strings.TrimPrefix(assetRelPath, "/"))
	if cleanRel == "." || strings.HasPrefix(cleanRel, "..") || filepath.IsAbs(cleanRel) {
		return "", errors.New("path asset tidak valid")
	}

	releaseDir := filepath.Join(s.rootDir, runtimeVersion, releaseID)
	fullPath := filepath.Join(releaseDir, cleanRel)
	if !strings.HasPrefix(fullPath, releaseDir+string(os.PathSeparator)) {
		return "", errors.New("path asset keluar dari direktori rilis")
	}
	info, err := os.Stat(fullPath)
	if err != nil || info.IsDir() {
		return "", os.ErrNotExist
	}
	return fullPath, nil
}

// ListReleases returns the active release per runtime version.
func (s *Store) ListReleases() ([]ReleaseInfo, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	entries, err := os.ReadDir(s.rootDir)
	if err != nil {
		return nil, err
	}

	out := make([]ReleaseInfo, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		rv := entry.Name()
		curBytes, err := os.ReadFile(filepath.Join(s.rootDir, rv, "current.txt"))
		if err != nil {
			continue
		}
		relID := strings.TrimSpace(string(curBytes))
		rawInfo, err := os.ReadFile(filepath.Join(s.rootDir, rv, relID, "release-info.json"))
		if err != nil {
			out = append(out, ReleaseInfo{RuntimeVersion: rv, ReleaseID: relID})
			continue
		}
		var info ReleaseInfo
		if json.Unmarshal(rawInfo, &info) == nil {
			out = append(out, info)
		}
	}
	return out, nil
}

func readExportMetadata(releaseDir string) (*ExpoExportMetadata, error) {
	raw, err := os.ReadFile(filepath.Join(releaseDir, "metadata.json"))
	if err != nil {
		return nil, err
	}
	var meta ExpoExportMetadata
	if err := json.Unmarshal(raw, &meta); err != nil {
		return nil, err
	}
	return &meta, nil
}

func buildAssetMetadata(
	releaseDir, relPath, ext, contentType, baseURL, runtimeVersion, releaseID string,
) (ManifestAsset, []byte, error) {
	normalizedRel := strings.ReplaceAll(relPath, "\\", "/")
	fullPath := filepath.Join(releaseDir, filepath.FromSlash(normalizedRel))
	data, err := os.ReadFile(fullPath)
	if err != nil {
		return ManifestAsset{}, nil, err
	}

	sum := sha256.Sum256(data)
	hashBase64URL := base64.RawURLEncoding.EncodeToString(sum[:])
	keyHex := hex.EncodeToString(sum[:16])

	fileExt := ""
	if ext != "" && ext != "bundle" {
		fileExt = "." + strings.TrimPrefix(ext, ".")
	}

	assetURL := fmt.Sprintf(
		"%s/ota/assets?runtimeVersion=%s&release=%s&asset=%s",
		baseURL,
		runtimeVersion,
		releaseID,
		normalizedRel,
	)

	return ManifestAsset{
		Hash:          hashBase64URL,
		Key:           keyHex,
		FileExtension: fileExt,
		ContentType:   contentType,
		URL:           assetURL,
	}, sum[:], nil
}

func uuidFromHash(sum []byte) string {
	var b [16]byte
	copy(b[:], sum[:16])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func contentTypeForExt(ext string) string {
	clean := strings.ToLower(strings.TrimPrefix(ext, "."))
	switch clean {
	case "js", "hbc", "bundle":
		return "application/javascript"
	case "png":
		return "image/png"
	case "jpg", "jpeg":
		return "image/jpeg"
	case "webp":
		return "image/webp"
	case "gif":
		return "image/gif"
	case "svg":
		return "image/svg+xml"
	case "ttf":
		return "font/ttf"
	case "otf":
		return "font/otf"
	case "woff2":
		return "font/woff2"
	case "json":
		return "application/json"
	default:
		if ct := mime.TypeByExtension("." + clean); ct != "" {
			return ct
		}
		return "application/octet-stream"
	}
}
