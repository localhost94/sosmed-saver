package security

import (
	"net/netip"
	"testing"
)

func TestValidateExternalURL(t *testing.T) {
	valid := []string{
		"https://www.instagram.com/reel/ABC123/",
		"http://cdn.example.com/video.mp4",
	}
	for _, raw := range valid {
		if _, err := ValidateExternalURL(raw); err != nil {
			t.Errorf("expected %q to be valid, got error: %v", raw, err)
		}
	}

	blocked := []string{
		"file:///etc/passwd",
		"ftp://example.com/file.mp4",
		"http://localhost:8080/secret",
		"http://127.0.0.1/admin",
		"http://10.0.0.1/internal",
		"http://192.168.1.1/router",
		"http://169.254.169.254/latest/meta-data/",
		"http://[::1]/secret",
	}
	for _, raw := range blocked {
		if _, err := ValidateExternalURL(raw); err == nil {
			t.Errorf("expected %q to be blocked, but got nil error", raw)
		}
	}
}

func TestIsBlockedAddr(t *testing.T) {
	cases := []struct {
		ip      string
		blocked bool
	}{
		{"127.0.0.1", true},
		{"10.10.0.5", true},
		{"172.16.0.1", true},
		{"192.168.0.10", true},
		{"100.64.0.1", true},
		{"169.254.169.254", true},
		{"::1", true},
		{"8.8.8.8", false},
		{"1.1.1.1", false},
	}

	for _, tc := range cases {
		addr := netip.MustParseAddr(tc.ip)
		if got := IsBlockedAddr(addr); got != tc.blocked {
			t.Errorf("IsBlockedAddr(%s) = %v, want %v", tc.ip, got, tc.blocked)
		}
	}
}
