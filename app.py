import time
import feedparser
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Cache structure to avoid rate limiting
feed_cache = {
    "data": None,
    "last_fetched": 0,
    "ttl": 300 # 5 minutes cache TTL
}

def parse_release_notes():
    feed_url = 'https://docs.cloud.google.com/feeds/bigquery-release-notes.xml'
    feed = feedparser.parse(feed_url)
    
    parsed_items = []
    for entry in feed.entries:
        html = entry.get('summary') or entry.get('content', [{}])[0].get('value', '')
        soup = BeautifulSoup(html, 'html.parser')
        
        # Check if entry has h3 tags grouping release items
        h3s = soup.find_all('h3')
        entry_title = entry.get('title', 'Unknown Date')
        entry_link = entry.get('link', 'https://docs.cloud.google.com/bigquery/docs/release-notes')
        
        if not h3s:
            # Check for generic content
            content_text = soup.get_text(separator=' ', strip=True)
            if content_text:
                parsed_items.append({
                    "date": entry_title,
                    "type": "General",
                    "content": html,
                    "text": content_text,
                    "link": entry_link
                })
        else:
            for h3 in h3s:
                note_type = h3.get_text(strip=True)
                siblings = []
                next_sib = h3.next_sibling
                while next_sib and next_sib.name != 'h3':
                    siblings.append(str(next_sib))
                    next_sib = next_sib.next_sibling
                
                content_html = "".join(siblings).strip()
                temp_soup = BeautifulSoup(content_html, 'html.parser')
                content_text = temp_soup.get_text(separator=' ', strip=True)
                
                if content_text:
                    parsed_items.append({
                        "date": entry_title,
                        "type": note_type,
                        "content": content_html,
                        "text": content_text,
                        "link": entry_link
                    })
                    
    return parsed_items

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Check if cache is valid and not forced to refresh
    if feed_cache["data"] and not force_refresh and (current_time - feed_cache["last_fetched"] < feed_cache["ttl"]):
        return jsonify({
            "source": "cache",
            "last_fetched": int(feed_cache["last_fetched"]),
            "items": feed_cache["data"]
        })
        
    try:
        items = parse_release_notes()
        feed_cache["data"] = items
        feed_cache["last_fetched"] = current_time
        return jsonify({
            "source": "live",
            "last_fetched": int(current_time),
            "items": items
        })
    except Exception as e:
        # Fallback to cache if feed fetch fails
        if feed_cache["data"]:
            return jsonify({
                "source": "fallback_cache",
                "error": str(e),
                "last_fetched": int(feed_cache["last_fetched"]),
                "items": feed_cache["data"]
            })
        return jsonify({"error": str(e), "items": []}), 500

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
