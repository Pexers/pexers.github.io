# Turns GitHub-style alerts into styled boxes (see _sass/_alert.scss):
#
#   > [!NOTE]
#   > Text, **Markdown** allowed.
#
# Types: NOTE, TIP, WARNING, CAUTION. Runs on the HTML after Markdown conversion.
ALERT = %r{<blockquote>\s*<p>\[!(NOTE|TIP|WARNING|CAUTION)\]\s*(.*?)</blockquote>}m

Jekyll::Hooks.register [:documents, :pages], :post_convert do |doc|
  next unless doc.output_ext == ".html"

  doc.content = doc.content.gsub(ALERT) do
    type = Regexp.last_match(1).downcase
    body = "<p>#{Regexp.last_match(2)}".delete_prefix("<p></p>")
    %(<div class="alert #{type}">\n<p class="alert-title">#{type.capitalize}</p>\n#{body.strip}\n</div>)
  end
end
