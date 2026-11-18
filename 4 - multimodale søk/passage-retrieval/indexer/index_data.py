#!/usr/bin/env python3
"""
Index Wikipedia articles with passage chunking for passage retrieval.
"""

import json
import os
import time
import requests
from typing import List, Dict

OPENSEARCH_URL = os.getenv("OPENSEARCH_URL", "http://localhost:9200")
INDEX_NAME = "wikipedia-passages"

# Index mapping with nested passages and Norwegian analyzer
INDEX_MAPPING = {
    "mappings": {
        "properties": {
            "title": {
                "type": "text",
                "analyzer": "norwegian",
                "fields": {
                    "keyword": {"type": "keyword"}
                }
            },
            "url": {"type": "keyword"},
            "full_text": {
                "type": "text",
                "analyzer": "norwegian"
            },
            "passages": {
                "type": "nested",
                "properties": {
                    "text": {
                        "type": "text",
                        "analyzer": "norwegian"
                    },
                    "number": {"type": "integer"}
                }
            }
        }
    }
}


def wait_for_opensearch(max_retries=30):
    """Wait for OpenSearch to be ready."""
    print(f"Waiting for OpenSearch at {OPENSEARCH_URL}...")
    for i in range(max_retries):
        try:
            response = requests.get(f"{OPENSEARCH_URL}/_cluster/health")
            if response.status_code == 200:
                print("OpenSearch is ready!")
                return True
        except requests.exceptions.ConnectionError:
            pass
        time.sleep(2)
    raise Exception("OpenSearch not available after retries")


def chunk_text(text: str, chunk_size: int = 20, overlap: int = 15) -> List[str]:
    """
    Split text into overlapping chunks based on word count.

    Args:
        text: Text to chunk
        chunk_size: Number of words per chunk
        overlap: Number of overlapping words between chunks

    Returns:
        List of text chunks
    """
    words = text.split()
    chunks = []

    if len(words) <= chunk_size:
        return [text]

    start = 0
    while start < len(words):
        end = start + chunk_size
        chunk_words = words[start:end]
        chunks.append(" ".join(chunk_words))

        # Move start forward, accounting for overlap
        start = end - overlap

        # Break if we're at the end
        if end >= len(words):
            break

    return chunks


def create_passage_document(article: Dict) -> Dict:
    """
    Convert an article into a document with nested passages.

    Args:
        article: Article dict with 'title', 'url', and 'text' keys

    Returns:
        Document ready for indexing with nested passages
    """
    passages = chunk_text(article['text'])

    return {
        "title": article['title'],
        "url": article.get('url', ''),
        "full_text": article['text'],
        "passages": [
            {
                "text": passage,
                "number": i
            }
            for i, passage in enumerate(passages)
        ]
    }


def create_index():
    """Create the index with mapping."""
    print(f"Creating index '{INDEX_NAME}'...")

    # Delete if exists
    requests.delete(f"{OPENSEARCH_URL}/{INDEX_NAME}")

    # Create with mapping
    response = requests.put(
        f"{OPENSEARCH_URL}/{INDEX_NAME}",
        json=INDEX_MAPPING,
        headers={"Content-Type": "application/json"}
    )

    if response.status_code not in [200, 201]:
        raise Exception(f"Failed to create index: {response.text}")

    print(f"Index '{INDEX_NAME}' created successfully")


def bulk_index_articles(articles: List[Dict]):
    """Bulk index articles with passages."""
    print(f"Indexing {len(articles)} articles...")

    bulk_data = []
    total_passages = 0

    for article in articles:
        doc = create_passage_document(article)
        total_passages += len(doc['passages'])

        # Bulk index format
        bulk_data.append(json.dumps({"index": {"_index": INDEX_NAME}}))
        bulk_data.append(json.dumps(doc))

    # Send bulk request
    bulk_body = "\n".join(bulk_data) + "\n"
    response = requests.post(
        f"{OPENSEARCH_URL}/_bulk",
        data=bulk_body,
        headers={"Content-Type": "application/x-ndjson"}
    )

    if response.status_code != 200:
        raise Exception(f"Bulk indexing failed: {response.text}")

    result = response.json()
    if result.get('errors'):
        print("Warning: Some documents failed to index")
        print(json.dumps(result, indent=2))

    print(f"Indexed {len(articles)} articles with {total_passages} total passages")


def load_articles() -> List[Dict]:
    """Load articles from NDJSON file."""
    articles = []
    with open('data/wikipedia_articles.ndjson', 'r', encoding='utf-8') as f:
        for line in f:
            if line.strip():
                articles.append(json.loads(line))
    return articles


def main():
    """Main indexing process."""
    try:
        wait_for_opensearch()
        create_index()
        articles = load_articles()
        bulk_index_articles(articles)

        # Refresh index
        requests.post(f"{OPENSEARCH_URL}/{INDEX_NAME}/_refresh")

        print("\n✅ Indexing completed successfully!")
        print(f"You can now explore the data at: {OPENSEARCH_URL}/{INDEX_NAME}/_search")

    except Exception as e:
        print(f"\n❌ Error during indexing: {e}")
        raise


if __name__ == "__main__":
    main()
