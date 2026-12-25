# Checks cau-kho/*.json before the app reads them. Run from the app folder: perl tests/check-daily.pl
use strict; use warnings; use JSON::PP;
binmode STDOUT, ':utf8';
my $bad = 0;
sub fail { print "FAIL $_[0]\n"; $bad++ }
open my $f, '<:encoding(UTF-8)', 'js/exam-format.js' or die "run this from the app folder\n";
my $format = do { local $/; <$f> };
for my $subject (qw(toan ly hoa sinh)) {
  my ($topics) = $format =~ /\n  $subject: \{.*?topics: \{(.*?)\n    \}/s;
  my %topic = map { $_ => 1 } $topics =~ /^\s+'?([a-z0-9-]+)'?:/mg;
  my $file = "cau-kho/$subject.json";
  open my $h, '<', $file or do { fail("$file missing"); next };
  my $pack = eval { JSON::PP->new->utf8->decode(do { local $/; <$h> }) } or do { fail("$file is not valid JSON: $@"); next };
  fail("$file header") unless ($pack->{format} // '') eq 'on-thi-9plus/1' && ($pack->{id} // '') eq "cau-kho-$subject" && ($pack->{subject} // '') eq $subject && $pack->{title};
  my (%seen, $last);
  for my $q (@{ $pack->{questions} }) {
    my $id = $q->{id} // '?';
    my $at = "$file $id";
    fail("$at: id must be a date") unless $id =~ /^20\d\d-[01]\d-[0-3]\d$/;
    fail("$at: id used twice") if $seen{$id}++;
    fail("$at: not in date order") if defined $last && $last ge $id;
    $last = $id;
    fail("$at: topic") unless $topic{ $q->{topic} // '' };
    fail("$at: level must be 3 or 4") unless ($q->{level} // '') =~ /^[34]$/;
    fail("$at: origin must be ai") unless ($q->{origin} // '') eq 'ai';
    for (qw(stem explain hard)) { fail("$at: $_ missing") unless length($q->{$_} // '') }
    my $part = $q->{part} // '';
    my @texts = ($q->{stem} // '', $q->{explain} // '');
    if ($part eq 'choice') {
      my @o = @{ $q->{options} || [] };
      my %o = map { $_ => 1 } @o;
      fail("$at: 4 different options") unless @o == 4 && keys %o == 4;
      fail("$at: answer A to D") unless ($q->{answer} // '') =~ /^[ABCD]$/;
      push @texts, @o;
    } elsif ($part eq 'truefalse') {
      my @s = @{ $q->{statements} || [] };
      fail("$at: 4 statements") unless @s == 4;
      for (@s) { fail("$at: statement") unless length($_->{text} // '') && JSON::PP::is_bool($_->{answer}) && ($_->{level} // '') =~ /^[1-4]$/; push @texts, $_->{text} // '' }
    } elsif ($part eq 'short') {
      fail("$at: short answer must be a number of at most 4 characters") unless ($q->{answer} // '') =~ /^(?=.{1,4}$)-?\d+(,\d+)?$/;
    } else { fail("$at: part") }
    for (@texts) {
      my $dollars = () = /\$/g;
      fail("$at: unpaired \$") if $dollars % 2;
      my ($open, $close) = (scalar(() = /\{/g), scalar(() = /\}/g));
      fail("$at: unpaired braces") if $open != $close;
      fail("$at: broken LaTeX escape") if /[\t\x08\f\r]/;
    }
  }
  print "ok $file, ", scalar(@{ $pack->{questions} }), " questions\n";
}
print $bad ? "$bad FAILED\n" : "All passed\n";
exit($bad ? 1 : 0);
