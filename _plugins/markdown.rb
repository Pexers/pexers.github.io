# Post-processes the HTML of every Markdown page:
#
# 1. GitHub-style alerts become styled boxes (see _sass/_alert.scss):
#
#      > [!NOTE]
#      > Text, **Markdown** allowed.
#
#    Types: NOTE, TIP, WARNING, CAUTION. Each type has an icon of the same name in _sass/_icons.scss.
# 2. Images load lazily, so long guides open fast.
ALERT = %r{<blockquote>\s*<p>\[!(NOTE|TIP|WARNING|CAUTION)\]\s*(.*?)</blockquote>}m
EAGER_IMG = /<img (?![^>]*\bloading=)/

Jekyll::Hooks.register [:documents, :pages], :post_convert do |doc|
  next unless doc.output_ext == ".html"

  html = doc.content.gsub(ALERT) do
    type = Regexp.last_match(1).downcase
    body = "<p>#{Regexp.last_match(2)}".delete_prefix("<p></p>")
    icon = %(<i class="icon icon-#{type}" aria-hidden="true"></i>)
    %(<div class="alert #{type}">\n<p class="alert-title">#{icon}#{type.capitalize}</p>\n#{body.strip}\n</div>)
  end
  doc.content = html.gsub(EAGER_IMG, '<img loading="lazy" ')
end
