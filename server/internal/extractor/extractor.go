package extractor

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/localhost94/sosmed-saver/server/internal/security"
)

const (
	maxResponseBytes = 4 * 1024 * 1024 // 4 MB cap for HTML/JSON scraping
	mobileUserAgent  = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
)

// CobaltRequest matches Cobalt API v10 request body so Sosmed Saver works seamlessly.
type CobaltRequest struct {
	URL          string `json:"url"`
	VideoQuality string `json:"videoQuality,omitempty"`
	DownloadMode string `json:"downloadMode,omitempty"`
}

// CobaltPickerItem represents one item in a multi-media carousel/slideshow.
type CobaltPickerItem struct {
	Type  string `json:"type"` // "photo" | "video" | "gif"
	URL   string `json:"url"`
	Thumb string `json:"thumb,omitempty"`
}

// CobaltResponse matches Cobalt API v10 response format.
type CobaltResponse struct {
	Status   string             `json:"status"` // "redirect" | "picker" | "error"
	URL      string             `json:"url,omitempty"`
	Filename string             `json:"filename,omitempty"`
	Audio    string             `json:"audio,omitempty"`
	Picker   []CobaltPickerItem `json:"picker,omitempty"`
	Error    *CobaltError       `json:"error,omitempty"`
}

type CobaltError struct {
	Code    string `json:"code"`
	Message string `json:"message,omitempty"`
}

type Service struct {
	client *http.Client
}

func NewService() *Service {
	return &Service{
		client: security.NewSafeHTTPClient(18 * time.Second),
	}
}

func NewServiceWithClient(client *http.Client) *Service {
	return &Service{client: client}
}

var (
	directVideoRe = regexp.MustCompile(`(?i)\.(mp4|mov|m4v|webm)(\?.*)?$`)
	directImageRe = regexp.MustCompile(`(?i)\.(jpg|jpeg|png|webp|gif|heic)(\?.*)?$`)
	directAudioRe = regexp.MustCompile(`(?i)\.(mp3|m4a|ogg|wav|aac)(\?.*)?$`)
	twitterPathRe = regexp.MustCompile(`(?i)/([^/]+)/status/(\d+)`)
	igShortcodeRe = regexp.MustCompile(`(?i)/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)`)
	igVideoURLRe  = regexp.MustCompile(`"video_url":"([^"]+)"`)
	igDisplayRe   = regexp.MustCompile(`"display_url":"([^"]+)"`)
	fbNativeHDRe  = regexp.MustCompile(`"browser_native_hd_url":"([^"]+)"`)
	fbNativeSDRe  = regexp.MustCompile(`"browser_native_sd_url":"([^"]+)"`)
	fbHDURLRe     = regexp.MustCompile(`"playable_url_quality_hd":"([^"]+)"`)
	fbSDURLRe     = regexp.MustCompile(`"playable_url":"([^"]+)"`)
	pinVideoRe    = regexp.MustCompile(`"url":"(https:[^"]+\.mp4[^"]*)"`)
)

func DetectPlatform(rawURL string) string {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return "unknown"
	}
	host := strings.ToLower(strings.TrimPrefix(parsed.Hostname(), "www."))
	switch {
	case host == "tiktok.com" || strings.HasSuffix(host, ".tiktok.com"):
		return "tiktok"
	case host == "instagram.com" || strings.HasSuffix(host, ".instagram.com") || host == "instagr.am":
		return "instagram"
	case host == "x.com" || host == "twitter.com" || host == "mobile.twitter.com" || host == "fxtwitter.com" || host == "vxtwitter.com":
		return "twitter"
	case host == "reddit.com" || strings.HasSuffix(host, ".reddit.com") || host == "redd.it":
		return "reddit"
	case host == "facebook.com" || strings.HasSuffix(host, ".facebook.com") || host == "fb.watch" || host == "fb.com":
		return "facebook"
	case host == "pinterest.com" || strings.HasSuffix(host, ".pinterest.com") || host == "pin.it":
		return "pinterest"
	case directVideoRe.MatchString(rawURL) || directImageRe.MatchString(rawURL) || directAudioRe.MatchString(rawURL):
		return "direct"
	default:
		return "unknown"
	}
}

func (s *Service) Resolve(ctx context.Context, req CobaltRequest) (*CobaltResponse, error) {
	parsed, err := security.ValidateExternalURL(req.URL)
	if err != nil {
		return nil, err
	}
	cleanURL := parsed.String()

	if directVideoRe.MatchString(cleanURL) || directImageRe.MatchString(cleanURL) || directAudioRe.MatchString(cleanURL) {
		filename := path.Base(parsed.Path)
		if filename == "" || filename == "/" || filename == "." {
			filename = "media.mp4"
		}
		return &CobaltResponse{
			Status:   "redirect",
			URL:      cleanURL,
			Filename: filename,
		}, nil
	}

	platform := DetectPlatform(cleanURL)
	switch platform {
	case "tiktok":
		return s.resolveTikTok(ctx, cleanURL, req.DownloadMode)
	case "twitter":
		return s.resolveTwitter(ctx, cleanURL)
	case "instagram":
		return s.resolveInstagram(ctx, cleanURL)
	case "reddit":
		return s.resolveReddit(ctx, cleanURL)
	case "facebook":
		return s.resolveFacebook(ctx, cleanURL)
	case "pinterest":
		return s.resolvePinterest(ctx, cleanURL)
	default:
		return nil, fmt.Errorf("platform belum didukung oleh extractor bawaan (%s)", platform)
	}
}

func (s *Service) doGet(ctx context.Context, targetURL string, headers map[string]string) ([]byte, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("User-Agent", mobileUserAgent)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, resp.Request.URL.String(), fmt.Errorf("upstream HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		return nil, resp.Request.URL.String(), err
	}
	return body, resp.Request.URL.String(), nil
}

type tikwmResp struct {
	Code int    `json:"code"`
	Msg  string `json:"msg"`
	Data *struct {
		Title       string   `json:"title"`
		Cover       string   `json:"cover"`
		Play        string   `json:"play"`
		HDPlay      string   `json:"hdplay"`
		Music       string   `json:"music"`
		Images      []string `json:"images"`
	} `json:"data"`
}

func (s *Service) resolveTikTok(ctx context.Context, rawURL, downloadMode string) (*CobaltResponse, error) {
	endpoint := "https://www.tikwm.com/api/?hd=1&url=" + url.QueryEscape(rawURL)
	body, _, err := s.doGet(ctx, endpoint, map[string]string{"Accept": "application/json"})
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil data TikTok: %w", err)
	}

	var parsed tikwmResp
	if err := json.Unmarshal(body, &parsed); err != nil || parsed.Code != 0 || parsed.Data == nil {
		msg := parsed.Msg
		if msg == "" {
			msg = "media TikTok tidak ditemukan"
		}
		return nil, errors.New(msg)
	}

	d := parsed.Data
	if downloadMode == "audio" && d.Music != "" {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      d.Music,
			Filename: "tiktok-audio.mp3",
		}, nil
	}

	if len(d.Images) > 0 {
		items := make([]CobaltPickerItem, 0, len(d.Images))
		for _, img := range d.Images {
			items = append(items, CobaltPickerItem{
				Type:  "photo",
				URL:   img,
				Thumb: img,
			})
		}
		return &CobaltResponse{
			Status: "picker",
			Picker: items,
			Audio:  d.Music,
		}, nil
	}

	videoURL := d.HDPlay
	if videoURL == "" {
		videoURL = d.Play
	}
	if videoURL == "" {
		return nil, errors.New("link video TikTok kosong")
	}

	return &CobaltResponse{
		Status:   "redirect",
		URL:      videoURL,
		Filename: "tiktok-video.mp4",
	}, nil
}

type fxTwitterResp struct {
	Tweet *struct {
		Media *struct {
			All []struct {
				Type         string `json:"type"`
				URL          string `json:"url"`
				ThumbnailURL string `json:"thumbnail_url"`
				Variants     []struct {
					Bitrate     int    `json:"bitrate"`
					ContentType string `json:"content_type"`
					URL         string `json:"url"`
				} `json:"variants"`
			} `json:"all"`
		} `json:"media"`
	} `json:"tweet"`
}

func (s *Service) resolveTwitter(ctx context.Context, rawURL string) (*CobaltResponse, error) {
	m := twitterPathRe.FindStringSubmatch(rawURL)
	if len(m) < 3 {
		return nil, errors.New("format link X/Twitter tidak valid (harus memuat /status/<id>)")
	}
	endpoint := fmt.Sprintf("https://api.fxtwitter.com/%s/status/%s", m[1], m[2])
	body, _, err := s.doGet(ctx, endpoint, map[string]string{"Accept": "application/json"})
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil data X/Twitter: %w", err)
	}

	var parsed fxTwitterResp
	if err := json.Unmarshal(body, &parsed); err != nil || parsed.Tweet == nil || parsed.Tweet.Media == nil || len(parsed.Tweet.Media.All) == 0 {
		return nil, errors.New("postingan X/Twitter tidak memiliki foto atau video")
	}

	items := make([]CobaltPickerItem, 0, len(parsed.Tweet.Media.All))
	for _, media := range parsed.Tweet.Media.All {
		if media.Type == "photo" && media.URL != "" {
			items = append(items, CobaltPickerItem{
				Type:  "photo",
				URL:   media.URL,
				Thumb: media.URL,
			})
		} else if (media.Type == "video" || media.Type == "gif") && media.URL != "" {
			bestURL := media.URL
			mp4s := make([]struct {
				bitrate int
				url     string
			}, 0)
			for _, v := range media.Variants {
				if v.ContentType == "video/mp4" && v.URL != "" {
					mp4s = append(mp4s, struct {
						bitrate int
						url     string
					}{bitrate: v.Bitrate, url: v.URL})
				}
			}
			sort.Slice(mp4s, func(i, j int) bool { return mp4s[i].bitrate > mp4s[j].bitrate })
			if len(mp4s) > 0 {
				bestURL = mp4s[0].url
			}
			items = append(items, CobaltPickerItem{
				Type:  media.Type,
				URL:   bestURL,
				Thumb: media.ThumbnailURL,
			})
		}
	}

	if len(items) == 0 {
		return nil, errors.New("media X/Twitter tidak ditemukan")
	}
	if len(items) == 1 {
		ext := "mp4"
		if items[0].Type == "photo" {
			ext = "jpg"
		}
		return &CobaltResponse{
			Status:   "redirect",
			URL:      items[0].URL,
			Filename: "twitter-media." + ext,
		}, nil
	}
	return &CobaltResponse{
		Status: "picker",
		Picker: items,
	}, nil
}

func (s *Service) resolveInstagram(ctx context.Context, rawURL string) (*CobaltResponse, error) {
	m := igShortcodeRe.FindStringSubmatch(rawURL)
	if len(m) < 2 {
		return nil, errors.New("format link Instagram tidak dikenali (gunakan link post/reel publik)")
	}
	embedURL := fmt.Sprintf("https://www.instagram.com/p/%s/embed/captioned/", m[1])
	body, _, err := s.doGet(ctx, embedURL, map[string]string{
		"User-Agent":      "SosmedSaver/1.1",
		"Accept":          "text/html,application/xhtml+xml",
		"Accept-Language": "en-US,en;q=0.9",
	})
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil halaman Instagram: %w", err)
	}

	htmlStr := string(body)
	if resp := parseInstagramGqlData(htmlStr, m[1]); resp != nil {
		return resp, nil
	}

	videoURL := firstSubmatchUnescaped(igVideoURLRe, htmlStr)
	if videoURL == "" {
		videoURL = extractMetaTag(htmlStr, "og:video")
	}
	imageURL := firstSubmatchUnescaped(igDisplayRe, htmlStr)
	if imageURL == "" {
		imageURL = extractMetaTag(htmlStr, "og:image")
	}

	if videoURL != "" {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      videoURL,
			Filename: fmt.Sprintf("instagram-%s.mp4", m[1]),
		}, nil
	}
	if imageURL != "" {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      imageURL,
			Filename: fmt.Sprintf("instagram-%s.jpg", m[1]),
		}, nil
	}

	return nil, errors.New("postingan Instagram privat atau dibatasi oleh Instagram")
}

func isUnescapedQuote(s string, i int) bool {
	if s[i] != '"' {
		return false
	}
	bs := 0
	for j := i - 1; j >= 0 && s[j] == '\\'; j-- {
		bs++
	}
	return bs%2 == 0
}

func parseInstagramGqlData(doc, shortcode string) *CobaltResponse {
	idx := strings.Index(doc, `\"gql_data\"`)
	if idx == -1 {
		return nil
	}
	start := idx
	for start > 0 && !isUnescapedQuote(doc, start) {
		start--
	}
	end := start + 1
	for end < len(doc) {
		if doc[end] == '\\' {
			end += 2
			continue
		}
		if doc[end] == '"' {
			break
		}
		end++
	}
	if start < 0 || end >= len(doc) || doc[start] != '"' || doc[end] != '"' {
		return nil
	}
	var unescaped string
	if err := json.Unmarshal([]byte(doc[start:end+1]), &unescaped); err != nil {
		return nil
	}
	type igNode struct {
		IsVideo    bool   `json:"is_video"`
		VideoURL   string `json:"video_url"`
		DisplayURL string `json:"display_url"`
		Sidecar    *struct {
			Edges []struct {
				Node *struct {
					IsVideo    bool   `json:"is_video"`
					VideoURL   string `json:"video_url"`
					DisplayURL string `json:"display_url"`
				} `json:"node"`
			} `json:"edges"`
		} `json:"edge_sidecar_to_children"`
	}
	var payload struct {
		GqlData struct {
			ShortcodeMedia *igNode `json:"shortcode_media"`
		} `json:"gql_data"`
	}
	if err := json.Unmarshal([]byte(unescaped), &payload); err != nil || payload.GqlData.ShortcodeMedia == nil {
		return nil
	}
	media := payload.GqlData.ShortcodeMedia
	if media.Sidecar != nil && len(media.Sidecar.Edges) > 0 {
		items := make([]CobaltPickerItem, 0, len(media.Sidecar.Edges))
		for _, e := range media.Sidecar.Edges {
			if e.Node == nil {
				continue
			}
			if e.Node.IsVideo && e.Node.VideoURL != "" {
				items = append(items, CobaltPickerItem{Type: "video", URL: e.Node.VideoURL, Thumb: e.Node.DisplayURL})
			} else if e.Node.DisplayURL != "" {
				items = append(items, CobaltPickerItem{Type: "photo", URL: e.Node.DisplayURL, Thumb: e.Node.DisplayURL})
			}
		}
		if len(items) > 0 {
			return &CobaltResponse{Status: "picker", Picker: items}
		}
	}
	if media.VideoURL != "" {
		return &CobaltResponse{Status: "redirect", URL: media.VideoURL, Filename: fmt.Sprintf("instagram-%s.mp4", shortcode)}
	}
	if media.DisplayURL != "" {
		return &CobaltResponse{Status: "redirect", URL: media.DisplayURL, Filename: fmt.Sprintf("instagram-%s.jpg", shortcode)}
	}
	return nil
}

func (s *Service) resolveReddit(ctx context.Context, rawURL string) (*CobaltResponse, error) {
	clean := strings.TrimRight(strings.Split(rawURL, "?")[0], "/")
	jsonURL := clean + ".json"
	body, _, err := s.doGet(ctx, jsonURL, map[string]string{"Accept": "application/json"})
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil data Reddit: %w", err)
	}

	var listings []struct {
		Data struct {
			Children []struct {
				Data struct {
					IsVideo     bool   `json:"is_video"`
					DestURL     string `json:"url_overridden_by_dest"`
					SecureMedia *struct {
						RedditVideo *struct {
							FallbackURL string `json:"fallback_url"`
						} `json:"reddit_video"`
					} `json:"secure_media"`
				} `json:"data"`
			} `json:"children"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &listings); err != nil || len(listings) == 0 || len(listings[0].Data.Children) == 0 {
		return nil, errors.New("postingan Reddit tidak ditemukan")
	}

	post := listings[0].Data.Children[0].Data
	if post.IsVideo && post.SecureMedia != nil && post.SecureMedia.RedditVideo != nil && post.SecureMedia.RedditVideo.FallbackURL != "" {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      html.UnescapeString(post.SecureMedia.RedditVideo.FallbackURL),
			Filename: "reddit-video.mp4",
		}, nil
	}
	if post.DestURL != "" && directImageRe.MatchString(post.DestURL) {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      post.DestURL,
			Filename: "reddit-image.jpg",
		}, nil
	}

	return nil, errors.New("postingan Reddit tidak berisi foto atau video langsung")
}

func (s *Service) resolveFacebook(ctx context.Context, rawURL string) (*CobaltResponse, error) {
	body, _, err := s.doGet(ctx, rawURL, map[string]string{
		"User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
		"Accept":          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
		"Accept-Language": "en-US,en;q=0.9",
		"Sec-Fetch-Dest":  "document",
		"Sec-Fetch-Mode":  "navigate",
		"Sec-Fetch-Site":  "none",
	})
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil halaman Facebook: %w", err)
	}

	htmlStr := string(body)
	videoURL := firstSubmatchUnescaped(fbNativeHDRe, htmlStr)
	if videoURL == "" {
		videoURL = firstSubmatchUnescaped(fbNativeSDRe, htmlStr)
	}
	if videoURL == "" {
		videoURL = firstSubmatchUnescaped(fbHDURLRe, htmlStr)
	}
	if videoURL == "" {
		videoURL = firstSubmatchUnescaped(fbSDURLRe, htmlStr)
	}
	if videoURL == "" {
		videoURL = extractMetaTag(htmlStr, "og:video")
	}
	if videoURL != "" {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      videoURL,
			Filename: "facebook-video.mp4",
		}, nil
	}

	imageURL := extractMetaTag(htmlStr, "og:image")
	if imageURL != "" {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      imageURL,
			Filename: "facebook-image.jpg",
		}, nil
	}

	return nil, errors.New("video atau foto Facebook tidak ditemukan (pastikan postingan bersifat publik)")
}

func (s *Service) resolvePinterest(ctx context.Context, rawURL string) (*CobaltResponse, error) {
	body, _, err := s.doGet(ctx, rawURL, map[string]string{
		"Accept": "text/html,application/xhtml+xml",
	})
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil halaman Pinterest: %w", err)
	}

	htmlStr := string(body)
	videoURL := firstSubmatchUnescaped(pinVideoRe, htmlStr)
	if videoURL == "" {
		videoURL = extractMetaTag(htmlStr, "og:video")
	}
	if videoURL != "" {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      videoURL,
			Filename: "pinterest-video.mp4",
		}, nil
	}

	imageURL := extractMetaTag(htmlStr, "og:image")
	if imageURL != "" {
		return &CobaltResponse{
			Status:   "redirect",
			URL:      imageURL,
			Filename: "pinterest-image.jpg",
		}, nil
	}

	return nil, errors.New("media Pinterest tidak ditemukan")
}

func firstSubmatchUnescaped(re *regexp.Regexp, src string) string {
	m := re.FindStringSubmatch(src)
	if len(m) < 2 {
		return ""
	}
	s := strings.ReplaceAll(m[1], `\u0026`, "&")
	s = strings.ReplaceAll(s, `\/`, "/")
	return html.UnescapeString(s)
}

func extractMetaTag(doc, property string) string {
	escaped := regexp.QuoteMeta(property)
	re := regexp.MustCompile(
		fmt.Sprintf(`(?i)<meta[^>]+(?:property|name)=["']%s["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']%s["']`, escaped, escaped),
	)
	m := re.FindStringSubmatch(doc)
	if len(m) >= 3 {
		if m[1] != "" {
			return html.UnescapeString(m[1])
		}
		if m[2] != "" {
			return html.UnescapeString(m[2])
		}
	}
	return ""
}
