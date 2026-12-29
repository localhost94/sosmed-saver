package ota

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func createSampleExpoExportZip(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)

	files := map[string]string{
		"metadata.json": `{"version":0,"bundler":"metro","fileMetadata":{"android":{"bundle":"_expo/static/js/android/index.hbc","assets":[{"path":"assets/icon.png","ext":"png"}]}}}`,
		"_expo/static/js/android/index.hbc": "console.log('ota-bundle-v1');",
		"assets/icon.png":                   "fake-png-bytes",
	}

	for name, content := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatalf("create zip entry %s: %v", name, err)
		}
		if _, err := w.Write([]byte(content)); err != nil {
			t.Fatalf("write zip entry %s: %v", name, err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("close zip: %v", err)
	}
	return buf.Bytes()
}

func TestOtaPublishManifestAndAssetFlow(t *testing.T) {
	store, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatalf("NewStore: %v", err)
	}
	h := NewHandler(store, "https://ota.kusuma.example", "secret-token")

	// 1. Before publish: manifest returns Expo v1 noUpdateAvailable directive
	req := httptest.NewRequest(http.MethodGet, "/ota/manifest", nil)
	req.Header.Set("expo-platform", "android")
	req.Header.Set("expo-runtime-version", "1.0.0")
	rec := httptest.NewRecorder()
	h.HandleManifest(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if rec.Header().Get("expo-protocol-version") != "1" {
		t.Fatalf("expected expo-protocol-version=1, got %q", rec.Header().Get("expo-protocol-version"))
	}
	if !strings.Contains(rec.Body.String(), "noUpdateAvailable") {
		t.Fatalf("expected noUpdateAvailable directive, got %s", rec.Body.String())
	}

	// 2. Unauthorized publish must fail
	zipData := createSampleExpoExportZip(t)
	pubReq := httptest.NewRequest(http.MethodPost, "/ota/publish?runtimeVersion=1.0.0", bytes.NewReader(zipData))
	pubRec := httptest.NewRecorder()
	h.HandlePublish(pubRec, pubReq)
	if pubRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", pubRec.Code)
	}

	// 3. Authorized publish succeeds
	pubReq2 := httptest.NewRequest(http.MethodPost, "/ota/publish?runtimeVersion=1.0.0", bytes.NewReader(zipData))
	pubReq2.Header.Set("Authorization", "Bearer secret-token")
	pubRec2 := httptest.NewRecorder()
	h.HandlePublish(pubRec2, pubReq2)
	if pubRec2.Code != http.StatusCreated {
		t.Fatalf("expected 201 on publish, got %d: %s", pubRec2.Code, pubRec2.Body.String())
	}

	// 4. Manifest now returns multipart/mixed with manifest part + valid launchAsset
	manReq := httptest.NewRequest(http.MethodGet, "/ota/manifest", nil)
	manReq.Header.Set("expo-platform", "android")
	manReq.Header.Set("expo-runtime-version", "1.0.0")
	manRec := httptest.NewRecorder()
	h.HandleManifest(manRec, manReq)

	if manRec.Code != http.StatusOK {
		t.Fatalf("expected 200 manifest, got %d", manRec.Code)
	}
	mediaType, params, err := mime.ParseMediaType(manRec.Header().Get("Content-Type"))
	if err != nil || mediaType != "multipart/mixed" {
		t.Fatalf("expected multipart/mixed, got %q (err=%v)", manRec.Header().Get("Content-Type"), err)
	}

	mr := multipart.NewReader(manRec.Body, params["boundary"])
	var manifest Manifest
	foundManifest := false
	for {
		p, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatalf("read multipart: %v", err)
		}
		if p.FormName() == "manifest" {
			data, _ := io.ReadAll(p)
			if err := json.Unmarshal(data, &manifest); err != nil {
				t.Fatalf("unmarshal manifest: %v", err)
			}
			foundManifest = true
		}
	}
	if !foundManifest {
		t.Fatal("manifest part not found in multipart response")
	}
	if manifest.RuntimeVersion != "1.0.0" || manifest.LaunchAsset.Hash == "" {
		t.Fatalf("unexpected manifest: %+v", manifest)
	}
	if len(manifest.Assets) != 1 {
		t.Fatalf("expected 1 asset, got %d", len(manifest.Assets))
	}

	// 5. Fetch the launchAsset via /ota/assets
	assetPath := strings.TrimPrefix(manifest.LaunchAsset.URL, "https://ota.kusuma.example")
	assetReq := httptest.NewRequest(http.MethodGet, assetPath, nil)
	assetRec := httptest.NewRecorder()
	h.HandleAsset(assetRec, assetReq)
	if assetRec.Code != http.StatusOK {
		t.Fatalf("expected 200 asset, got %d", assetRec.Code)
	}
	if assetRec.Body.String() != "console.log('ota-bundle-v1');" {
		t.Fatalf("unexpected asset content: %q", assetRec.Body.String())
	}
}
