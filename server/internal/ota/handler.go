package ota

import (
	"archive/zip"
	"bytes"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"os"
	"path/filepath"
	"strings"
)

type Handler struct {
	store      *Store
	publicURL  string
	adminToken string
}

func NewHandler(store *Store, publicURL, adminToken string) *Handler {
	return &Handler{
		store:      store,
		publicURL:  strings.TrimRight(publicURL, "/"),
		adminToken: strings.TrimSpace(adminToken),
	}
}

func (h *Handler) effectivePublicURL(r *http.Request) string {
	if h.publicURL != "" {
		return h.publicURL
	}
	scheme := "http"
	if r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	return fmt.Sprintf("%s://%s", scheme, r.Host)
}

// HandleManifest serves the Expo Updates v1 manifest endpoint (`GET /ota/manifest`).
func (h *Handler) HandleManifest(w http.ResponseWriter, r *http.Request) {
	platform := strings.TrimSpace(r.Header.Get("expo-platform"))
	if platform == "" {
		platform = strings.TrimSpace(r.URL.Query().Get("platform"))
	}
	if platform == "" {
		platform = "android"
	}

	runtimeVersion := strings.TrimSpace(r.Header.Get("expo-runtime-version"))
	if runtimeVersion == "" {
		runtimeVersion = strings.TrimSpace(r.URL.Query().Get("runtime-version"))
	}
	if runtimeVersion == "" {
		http.Error(w, "header expo-runtime-version wajib diisi", http.StatusBadRequest)
		return
	}

	manifest, err := h.store.BuildManifest(runtimeVersion, platform, h.effectivePublicURL(r))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			h.writeNoUpdateDirective(w)
			return
		}
		http.Error(w, "gagal membangun manifest OTA", http.StatusInternalServerError)
		return
	}

	// If client already runs this exact update ID, return noUpdateAvailable directive
	currentUpdateID := strings.TrimSpace(r.Header.Get("expo-current-update-id"))
	if currentUpdateID != "" && strings.EqualFold(currentUpdateID, manifest.ID) {
		h.writeNoUpdateDirective(w)
		return
	}

	manifestJSON, err := json.Marshal(manifest)
	if err != nil {
		http.Error(w, "gagal serialisasi manifest", http.StatusInternalServerError)
		return
	}

	w.Header().Set("expo-protocol-version", "1")
	w.Header().Set("expo-sfv-version", "0")
	w.Header().Set("cache-control", "private, max-age=0")

	accept := r.Header.Get("Accept")
	if strings.Contains(accept, "application/json") && !strings.Contains(accept, "multipart/mixed") {
		w.Header().Set("Content-Type", "application/expo+json; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(manifestJSON)
		return
	}

	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)

	partHeader := make(textproto.MIMEHeader)
	partHeader.Set("Content-Disposition", `form-data; name="manifest"`)
	partHeader.Set("Content-Type", "application/json; charset=utf-8")
	part, err := mw.CreatePart(partHeader)
	if err != nil {
		http.Error(w, "gagal membuat multipart response", http.StatusInternalServerError)
		return
	}
	_, _ = part.Write(manifestJSON)

	extHeader := make(textproto.MIMEHeader)
	extHeader.Set("Content-Disposition", `form-data; name="extensions"`)
	extHeader.Set("Content-Type", "application/json; charset=utf-8")
	extPart, err := mw.CreatePart(extHeader)
	if err == nil {
		_, _ = extPart.Write([]byte(`{"assetRequestHeaders":{}}`))
	}

	_ = mw.Close()

	w.Header().Set("Content-Type", fmt.Sprintf("multipart/mixed; boundary=%s", mw.Boundary()))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(buf.Bytes())
}

func (h *Handler) writeNoUpdateDirective(w http.ResponseWriter) {
	w.Header().Set("expo-protocol-version", "1")
	w.Header().Set("expo-sfv-version", "0")
	w.Header().Set("cache-control", "private, max-age=0")

	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	partHeader := make(textproto.MIMEHeader)
	partHeader.Set("Content-Disposition", `form-data; name="directive"`)
	partHeader.Set("Content-Type", "application/json; charset=utf-8")
	if part, err := mw.CreatePart(partHeader); err == nil {
		_, _ = part.Write([]byte(`{"type":"noUpdateAvailable"}`))
	}
	_ = mw.Close()

	w.Header().Set("Content-Type", fmt.Sprintf("multipart/mixed; boundary=%s", mw.Boundary()))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(buf.Bytes())
}

// HandleAsset serves immutable OTA bundle/static assets (`GET /ota/assets`).
func (h *Handler) HandleAsset(w http.ResponseWriter, r *http.Request) {
	rv := r.URL.Query().Get("runtimeVersion")
	rel := r.URL.Query().Get("release")
	asset := r.URL.Query().Get("asset")

	fullPath, err := h.store.ResolveAssetPath(rv, rel, asset)
	if err != nil {
		http.Error(w, "asset tidak ditemukan", http.StatusNotFound)
		return
	}

	ext := filepath.Ext(fullPath)
	w.Header().Set("Content-Type", contentTypeForExt(ext))
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeFile(w, r, fullPath)
}

// HandlePublish accepts a zipped `expo export` directory (`POST /ota/publish?runtimeVersion=1.0.0`).
func (h *Handler) HandlePublish(w http.ResponseWriter, r *http.Request) {
	if h.adminToken == "" {
		http.Error(w, "OTA_ADMIN_TOKEN belum diset di server", http.StatusServiceUnavailable)
		return
	}

	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	token := strings.TrimPrefix(auth, "Bearer ")
	if auth == token || subtle.ConstantTimeCompare([]byte(token), []byte(h.adminToken)) != 1 {
		http.Error(w, "token tidak valid", http.StatusUnauthorized)
		return
	}

	runtimeVersion := strings.TrimSpace(r.URL.Query().Get("runtimeVersion"))
	if runtimeVersion == "" {
		runtimeVersion = strings.TrimSpace(r.Header.Get("expo-runtime-version"))
	}
	if runtimeVersion == "" {
		http.Error(w, "parameter runtimeVersion wajib diisi", http.StatusBadRequest)
		return
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(r.Body, maxZipExtractBytes+1))
	if err != nil {
		http.Error(w, "gagal membaca body zip", http.StatusBadRequest)
		return
	}
	if int64(len(bodyBytes)) > maxZipExtractBytes {
		http.Error(w, "ukuran upload melebihi batas 150 MB", http.StatusRequestEntityTooLarge)
		return
	}

	zr, err := zip.NewReader(bytes.NewReader(bodyBytes), int64(len(bodyBytes)))
	if err != nil {
		http.Error(w, "body bukan arsip ZIP yang valid", http.StatusBadRequest)
		return
	}

	info, err := h.store.PublishZip(runtimeVersion, zr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":  "published",
		"release": info,
	})
}

// HandleStatus returns currently active OTA releases (`GET /ota/status`).
func (h *Handler) HandleStatus(w http.ResponseWriter, r *http.Request) {
	releases, err := h.store.ListReleases()
	if err != nil {
		http.Error(w, "gagal membaca status OTA", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"releases": releases,
	})
}
