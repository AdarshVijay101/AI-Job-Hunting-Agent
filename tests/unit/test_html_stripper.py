from src.pipeline.html_stripper import strip_html, looks_like_html


def test_strips_basic_tags():
    assert strip_html("<p>Hello <b>world</b></p>") == "Hello world"


def test_returns_none_for_none():
    assert strip_html(None) is None


def test_returns_none_for_empty_string():
    assert strip_html("") is None
    assert strip_html("   ") is None


def test_block_tags_become_newlines():
    result = strip_html("<p>First</p><p>Second</p>")
    assert "First" in result
    assert "Second" in result
    assert "\n" in result


def test_li_tags_become_newlines():
    result = strip_html("<ul><li>Item 1</li><li>Item 2</li></ul>")
    assert "Item 1" in result
    assert "Item 2" in result


def test_removes_script_blocks_entirely():
    result = strip_html('<p>Visible</p><script>alert("xss")</script>')
    assert "Visible" in result
    assert "alert" not in result
    assert "script" not in result


def test_removes_style_blocks_entirely():
    result = strip_html("<style>body { color: red; }</style><p>Text</p>")
    assert "Text" in result
    assert "color" not in result


def test_decodes_html_entities():
    assert strip_html("AT&amp;T") == "AT&T"
    assert strip_html("&lt;div&gt;") == "<div>"


def test_nbsp_becomes_space():
    assert strip_html("Hello&nbsp;World") == "Hello World"


def test_collapses_multiple_spaces():
    result = strip_html("<p>Hello    world</p>")
    assert "  " not in result


def test_looks_like_html_true():
    assert looks_like_html("<p>Hello</p>") is True
    assert looks_like_html("<br/>") is True


def test_looks_like_html_false():
    assert looks_like_html("Just plain text") is False
