# YouTube Channel Analyzer

A **Claude Code desktop app** plugin that analyzes YouTube channels to provide insights on content, engagement, and growth patterns.

> **Note:** This plugin only works in the [Claude Code desktop app](https://claude.com/download), not in the web browser (claude.ai) or mobile app.

## Features

- **Content Analysis**: Video topics, tags, titles, thumbnails, and engagement patterns
- **Dual Data Sources**: Uses YouTube Data API v3 (with API key) or yt-dlp (no API key needed)
- **Engagement Metrics**: Views, likes, comments, engagement rate per video
- **Upload Patterns**: Frequency analysis and date ranges
- **Top Videos**: Rankings by view count
- **Content Tags**: Most commonly used tags across videos
- **Duration Distribution**: Shorts, standard, and long-form video breakdown

## Installation

### Via Plugin Directory (Recommended)
```bash
/plugin install yt-channel-analyzer --marketplace mokshpatel555-create/yt-channel-analyzer
```

### Local Development
1. Clone this repository
2. Run with `--plugin-dir` pointing to this folder:
   ```bash
   claude --plugin-dir /path/to/yt-channel-analyzer
   ```
3. Or set `CLAUDE_CODE_PLUGIN_DIRS` environment variable

## Usage

```bash
/yt-analyze <channel-url> [api|yt-dlp|auto]
```

### Examples
```bash
# Analyze using auto-detection (API if key configured, otherwise yt-dlp)
/yt-analyze https://www.youtube.com/@mkbhd

# Force YouTube Data API
/yt-analyze https://www.youtube.com/@mkbhd api

# Force yt-dlp
/yt-analyze https://www.youtube.com/@mkbhd yt-dlp
```

### Supported URL Formats
- `https://www.youtube.com/@handle`
- `https://www.youtube.com/channel/UC...`
- `https://www.youtube.com/c/customname`
- `https://www.youtube.com/user/username`

## Configuration

### YouTube Data API (Optional)
For higher rate limits and more complete data, add a YouTube Data API v3 key:

1. Get an API key from [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
2. Enable YouTube Data API v3
3. Configure in Claude Code:
   ```bash
   /config plugins.yt-channel-analyzer.youtubeApiKey
   ```

Or add to your user config:
```json
{
  "youtubeApiKey": "YOUR_API_KEY_HERE"
}
```

## Requirements

- **yt-dlp** (for yt-dlp mode): Install from https://github.com/yt-dlp/yt-dlp
- **YouTube Data API v3 key** (for API mode): Get from Google Cloud Console

## License

MIT