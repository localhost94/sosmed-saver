package extractor

import (
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/localhost94/sosmed-saver/server/internal/cache"
	"github.com/localhost94/sosmed-saver/server/internal/security"
)

type Handler struct {
	service *Service
	cache   *cache.TTLCache[string, *CobaltResponse]
	limiter *security.RateLimiter
	apiKey  string
}

func NewHandler(service *Service, rateLimitRPM int, apiKey string) *Handler {
	return &Handler{
		service: service,
		cache:   cache.NewTTLCache[string, *CobaltResponse](10*time.Minute, 256),
		limiter: security.NewRateLimiter(rateLimitRPM),
		apiKey:  strings.TrimSpace(apiKey),
	}
}

// HandleResolve handles `POST /api/resolve` and `POST /` using the Cobalt API v10 contract.
func (h *Handler) HandleResolve(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if h.apiKey != "" && !h.isAuthorized(r) {
		writeCobaltError(w, http.StatusUnauthorized, "error.api.auth.invalid", "API key tidak valid")
		return
	}

	if !h.limiter.Allow(security.ClientIP(r)) {
		writeCobaltError(w, http.StatusTooManyRequests, "error.api.rate_exceeded", "Terlalu banyak permintaan, coba lagi sebentar lagi")
		return
	}

	var req CobaltRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024)).Decode(&req); err != nil {
		writeCobaltError(w, http.StatusBadRequest, "error.api.body.invalid", "Body JSON tidak valid")
		return
	}

	req.URL = strings.TrimSpace(req.URL)
	if req.URL == "" {
		writeCobaltError(w, http.StatusBadRequest, "error.api.link.empty", "Field url wajib diisi")
		return
	}

	cacheKey := req.URL + "|" + req.DownloadMode + "|" + req.VideoQuality
	if cached, ok := h.cache.Get(cacheKey); ok {
		w.Header().Set("X-Cache", "HIT")
		_ = json.NewEncoder(w).Encode(cached)
		return
	}

	result, err := h.service.Resolve(r.Context(), req)
	if err != nil {
		writeCobaltError(w, http.StatusBadRequest, "error.api.fetch.fail", err.Error())
		return
	}

	h.cache.Set(cacheKey, result)
	w.Header().Set("X-Cache", "MISS")
	_ = json.NewEncoder(w).Encode(result)
}

func (h *Handler) isAuthorized(r *http.Request) bool {
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	if auth == "" {
		return false
	}
	token := auth
	switch {
	case strings.HasPrefix(auth, "Api-Key "):
		token = strings.TrimPrefix(auth, "Api-Key ")
	case strings.HasPrefix(auth, "Bearer "):
		token = strings.TrimPrefix(auth, "Bearer ")
	}
	return subtle.ConstantTimeCompare([]byte(strings.TrimSpace(token)), []byte(h.apiKey)) == 1
}

func writeCobaltError(w http.ResponseWriter, statusCode int, code, message string) {
	w.WriteHeader(statusCode)
	_ = json.NewEncoder(w).Encode(CobaltResponse{
		Status: "error",
		Error: &CobaltError{
			Code:    code,
			Message: message,
		},
	})
}
