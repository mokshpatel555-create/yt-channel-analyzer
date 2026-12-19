import { Register, $, ToolCallEvent, ToolResultEvent, CommandRunEvent } from 'claude-code'

export const register: Register = (on, options) => {
  // Register slash command
  $.command.register({
    name: 'yt-analyze',
    description: 'Analyze a YouTube channel - content, engagement, and growth patterns'
  })

  // Handle the slash command
  on('command.run', { command: 'yt-analyze' }, async ($, e) => {
    const args = e.args.trim().split(/\s+/)
    const channelUrl = args[0]
    const method = args[1] || 'auto' // 'api', 'yt-dlp', or 'auto'

    if (!channelUrl) {
      return { text: 'Usage: /yt-analyze <channel-url> [api|yt-dlp|auto]' }
    }

    // Extract channel ID from URL
    const channelId = extractChannelId(channelUrl)
    if (!channelId) {
      return { text: 'Could not extract channel ID from URL. Use format: https://www.youtube.com/@channelname or https://www.youtube.com/channel/UC...' }
    }

    // Fetch channel data based on method
    let channelData: ChannelData
    try {
      if (method === 'api' || (method === 'auto' && options.youtubeApiKey)) {
        channelData = await fetchViaApi($, channelId, options.youtubeApiKey)
      } else {
        channelData = await fetchViaYtDlp($, channelUrl)
      }
    } catch (err) {
      return { text: `Error fetching channel data: ${err.message}` }
    }

    // Generate analysis report
    const report = generateAnalysisReport(channelData)
    return { text: report }
  })

  // Store API key in options if provided via userConfig
  on('session.start', ($, e) => {
    if (e.userConfig?.youtubeApiKey) {
      options.youtubeApiKey = e.userConfig.youtubeApiKey
    }
  })
}

interface ChannelData {
  id: string
  title: string
  description: string
  subscriberCount: number
  viewCount: number
  videoCount: number
  publishedAt: string
  thumbnails: Record<string, { url: string; width: number; height: number }>
  videos: VideoData[]
}

interface VideoData {
  id: string
  title: string
  description: string
  publishedAt: string
  viewCount: number
  likeCount: number
  commentCount: number
  duration: string
  tags: string[]
  thumbnails: Record<string, { url: string; width: number; height: number }>
}

function extractChannelId(url: string): string | null {
  // Handle @handle format
  const handleMatch = url.match(/youtube\.com\/@([^\/\?]+)/)
  if (handleMatch) return handleMatch[1]

  // Handle /channel/UC... format
  const channelMatch = url.match(/youtube\.com\/channel\/([^\/\?]+)/)
  if (channelMatch) return channelMatch[1]

  // Handle /c/ format
  const customMatch = url.match(/youtube\.com\/c\/([^\/\?]+)/)
  if (customMatch) return customMatch[1]

  // Handle /user/ format
  const userMatch = url.match(/youtube\.com\/user\/([^\/\?]+)/)
  if (userMatch) return userMatch[1]

  return null
}

async function fetchViaApi($: $, channelId: string, apiKey: string): Promise<ChannelData> {
  const baseUrl = 'https://www.googleapis.com/youtube/v3'

  // Get channel info
  const channelResp = await $.fetch.get(`${baseUrl}/channels?part=snippet,statistics,contentDetails&id=${channelId}&key=${apiKey}`)
  const channelJson = await channelResp.json()

  if (!channelJson.items?.length) {
    throw new Error('Channel not found')
  }

  const channel = channelJson.items[0]
  const uploadsPlaylistId = channel.contentDetails.relatedPlaylists.uploads

  // Get recent videos (up to 50)
  const videos: VideoData[] = []
  let nextPageToken: string | undefined

  do {
    const playlistResp = await $.fetch.get(
      `${baseUrl}/playlistItems?part=snippet,contentDetails&playlistId=${uploadsPlaylistId}&maxResults=50${nextPageToken ? `&pageToken=${nextPageToken}` : ''}&key=${apiKey}`
    )
    const playlistJson = await playlistResp.json()

    if (!playlistJson.items?.length) break

    const videoIds = playlistJson.items.map((item: any) => item.contentDetails.videoId).join(',')
    const videoResp = await $.fetch.get(`${baseUrl}/videos?part=snippet,statistics,contentDetails&id=${videoIds}&key=${apiKey}`)
    const videoJson = await videoResp.json()

    for (const video of videoJson.items || []) {
      videos.push({
        id: video.id,
        title: video.snippet.title,
        description: video.snippet.description,
        publishedAt: video.snippet.publishedAt,
        viewCount: parseInt(video.statistics.viewCount || '0'),
        likeCount: parseInt(video.statistics.likeCount || '0'),
        commentCount: parseInt(video.statistics.commentCount || '0'),
        duration: video.contentDetails.duration,
        tags: video.snippet.tags || [],
        thumbnails: video.snippet.thumbnails
      })
    }

    nextPageToken = playlistJson.nextPageToken
  } while (nextPageToken && videos.length < 50)

  return {
    id: channel.id,
    title: channel.snippet.title,
    description: channel.snippet.description,
    subscriberCount: parseInt(channel.statistics.subscriberCount || '0'),
    viewCount: parseInt(channel.statistics.viewCount || '0'),
    videoCount: parseInt(channel.statistics.videoCount || '0'),
    publishedAt: channel.snippet.publishedAt,
    thumbnails: channel.snippet.thumbnails,
    videos
  }
}

async function fetchViaYtDlp($: $, channelUrl: string): Promise<ChannelData> {
  // Use yt-dlp to get channel info and video list
  const result = await $.process.run({
    command: 'yt-dlp',
    args: ['--flat-playlist', '--dump-json', '--no-download', channelUrl],
    timeout: 120000
  })

  if (result.code !== 0) {
    throw new Error(`yt-dlp failed: ${result.stderr}`)
  }

  const lines = result.stdout.trim().split('\n').filter(Boolean)
  const videos: VideoData[] = []

  for (const line of lines.slice(0, 50)) {
    try {
      const data = JSON.parse(line)
      videos.push({
        id: data.id,
        title: data.title,
        description: data.description || '',
        publishedAt: data.upload_date ? formatDate(data.upload_date) : '',
        viewCount: data.view_count || 0,
        likeCount: data.like_count || 0,
        commentCount: data.comment_count || 0,
        duration: formatDuration(data.duration || 0),
        tags: data.tags || [],
        thumbnails: data.thumbnails ? { default: { url: data.thumbnails[0]?.url || '', width: 120, height: 90 } } : {}
      })
    } catch {
      // Skip malformed lines
    }
  }

  // Get channel info from first video's channel data
  const firstVideo = lines[0] ? JSON.parse(lines[0]) : {}
  const channelId = firstVideo.channel_id || firstVideo.uploader_id || 'unknown'

  return {
    id: channelId,
    title: firstVideo.channel || firstVideo.uploader || 'Unknown Channel',
    description: firstVideo.channel_description || '',
    subscriberCount: firstVideo.channel_follower_count || 0,
    viewCount: videos.reduce((sum, v) => sum + v.viewCount, 0),
    videoCount: videos.length,
    publishedAt: '',
    thumbnails: {},
    videos
  }
}

function formatDate(uploadDate: string): string {
  if (uploadDate.length === 8) {
    return `${uploadDate.slice(0,4)}-${uploadDate.slice(4,6)}-${uploadDate.slice(6,8)}`
  }
  return uploadDate
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  return `${m}:${s.toString().padStart(2, '0')}`
}

function generateAnalysisReport(data: ChannelData): string {
  const { title, subscriberCount, viewCount, videoCount, videos, publishedAt } = data

  if (videos.length === 0) {
    return `## ${title}\n\nNo videos found to analyze.`
  }

  // Calculate metrics
  const totalViews = videos.reduce((sum, v) => sum + v.viewCount, 0)
  const totalLikes = videos.reduce((sum, v) => sum + v.likeCount, 0)
  const totalComments = videos.reduce((sum, v) => sum + v.commentCount, 0)
  const avgViews = Math.round(totalViews / videos.length)
  const avgLikes = Math.round(totalLikes / videos.length)
  const avgComments = Math.round(totalComments / videos.length)
  const engagementRate = totalViews > 0 ? ((totalLikes + totalComments) / totalViews * 100).toFixed(2) : '0'

  // Top videos by views
  const topVideos = [...videos].sort((a, b) => b.viewCount - a.viewCount).slice(0, 5)

  // Upload frequency analysis
  const dates = videos.map(v => new Date(v.publishedAt)).filter(d => !isNaN(d.getTime())).sort((a, b) => a.getTime() - b.getTime())
  let uploadFrequency = 'N/A'
  if (dates.length >= 2) {
    const daysSpan = (dates[dates.length - 1].getTime() - dates[0].getTime()) / (1000 * 60 * 60 * 24)
    uploadFrequency = `${(daysSpan / (dates.length - 1)).toFixed(1)} days per video`
  }

  // Common tags
  const allTags = videos.flatMap(v => v.tags)
  const tagCounts: Record<string, number> = {}
  for (const tag of allTags) {
    tagCounts[tag] = (tagCounts[tag] || 0) + 1
  }
  const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 10)

  // Video duration distribution
  const durations = videos.map(v => parseDuration(v.duration)).filter(d => d > 0)
  const avgDuration = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0
  const shortCount = durations.filter(d => d < 60).length
  const mediumCount = durations.filter(d => d >= 60 && d < 600).length
  const longCount = durations.filter(d => d >= 600).length

  return `## 📊 YouTube Channel Analysis: ${title}

### Channel Overview
- **Subscribers:** ${subscriberCount.toLocaleString()}
- **Total Views:** ${viewCount.toLocaleString()}
- **Total Videos:** ${videoCount.toLocaleString()}
- **Channel Created:** ${publishedAt ? new Date(publishedAt).toLocaleDateString() : 'Unknown'}
- **Analyzed Videos:** ${videos.length} (most recent)

### Engagement Metrics
- **Average Views/Video:** ${avgViews.toLocaleString()}
- **Average Likes/Video:** ${avgLikes.toLocaleString()}
- **Average Comments/Video:** ${avgComments.toLocaleString()}
- **Engagement Rate:** ${engagementRate}%

### Upload Pattern
- **Frequency:** ${uploadFrequency}
- **Date Range:** ${dates.length >= 2 ? `${dates[0].toLocaleDateString()} — ${dates[dates.length - 1].toLocaleDateString()}` : 'N/A'}

### Top 5 Videos by Views
${topVideos.map((v, i) => `${i + 1}. **${v.title}** — ${v.viewCount.toLocaleString()} views (${v.likeCount.toLocaleString()} 👍, ${v.commentCount.toLocaleString()} 💬)`).join('\n')}

### Content Tags (Top 10)
${topTags.length > 0 ? topTags.map(([tag, count]) => `- ${tag} (${count})`).join('\n') : 'No tags found'}

### Video Duration Distribution
- **Shorts (< 1 min):** ${shortCount}
- **Standard (1–10 min):** ${mediumCount}
- **Long-form (> 10 min):** ${longCount}
- **Average Duration:** ${formatDurationSec(avgDuration)}
`
}

function parseDuration(isoDuration: string): number {
  // Parse ISO 8601 duration (PT1H2M3S)
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!match) return 0
  const h = parseInt(match[1] || '0')
  const m = parseInt(match[2] || '0')
  const s = parseInt(match[3] || '0')
  return h * 3600 + m * 60 + s
}

function formatDurationSec(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}h ${m}m ${s}s`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}