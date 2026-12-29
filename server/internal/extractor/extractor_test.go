package extractor

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestDetectPlatform(t *testing.T) {
	cases := map[string]string{
		"https://www.instagram.com/reel/Cx123/":          "instagram",
		"https://vt.tiktok.com/ZSY123/":                  "tiktok",
		"https://x.com/user/status/123456":               "twitter",
		"https://www.reddit.com/r/golang/comments/1/x/":  "reddit",
		"https://fb.watch/abc123/":                       "facebook",
		"https://pin.it/abc123":                          "pinterest",
		"https://cdn.example.com/clip.mp4":               "direct",
		"https://example.com/article":                    "unknown",
	}
	for input, want := range cases {
		if got := DetectPlatform(input); got != want {
			t.Errorf("DetectPlatform(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestHandleResolveDirectMediaAndCaching(t *testing.T) {
	svc := NewService()
	h := NewHandler(svc, 30, "test-key")

	// Unauthorized fails
	body := `{"url":"https://cdn.example.com/demo.mp4"}`
	req := httptest.NewRequest(http.MethodPost, "/api/resolve", bytes.NewBufferString(body))
	rec := httptest.NewRecorder()
	h.HandleResolve(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}

	// Authorized succeeds with MISS then HIT
	req2 := httptest.NewRequest(http.MethodPost, "/api/resolve", bytes.NewBufferString(body))
	req2.Header.Set("Authorization", "Api-Key test-key")
	rec2 := httptest.NewRecorder()
	h.HandleResolve(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec2.Code, rec2.Body.String())
	}
	if rec2.Header().Get("X-Cache") != "MISS" {
		t.Fatalf("expected X-Cache=MISS, got %q", rec2.Header().Get("X-Cache"))
	}

	var resp CobaltResponse
	if err := json.Unmarshal(rec2.Body.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if resp.Status != "redirect" || resp.URL != "https://cdn.example.com/demo.mp4" {
		t.Fatalf("unexpected response: %+v", resp)
	}

	// Second identical request should hit cache
	req3 := httptest.NewRequest(http.MethodPost, "/api/resolve", bytes.NewBufferString(body))
	req3.Header.Set("Authorization", "Api-Key test-key")
	rec3 := httptest.NewRecorder()
	h.HandleResolve(rec3, req3)
	if rec3.Header().Get("X-Cache") != "HIT" {
		t.Fatalf("expected X-Cache=HIT, got %q", rec3.Header().Get("X-Cache"))
	}

	// SSRF URL must be blocked
	ssrfReq := httptest.NewRequest(http.MethodPost, "/api/resolve", bytes.NewBufferString(`{"url":"http://127.0.0.1:8090/healthz"}`))
	ssrfReq.Header.Set("Authorization", "Api-Key test-key")
	ssrfRec := httptest.NewRecorder()
	h.HandleResolve(ssrfRec, ssrfReq)
	if ssrfRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for SSRF URL, got %d", ssrfRec.Code)
	}
}
