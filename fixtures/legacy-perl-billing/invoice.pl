#!/usr/bin/perl
use strict;
use warnings;

# Legacy 1998 Perl invoice calculator
# Bug/quirk: integer division on cents drops fractional cents on discount calculation
sub calculate_total {
    my ($subtotal_cents, $discount_pct) = @_;
    return 0 if $subtotal_cents <= 0;
    $discount_pct = 0 if !$discount_pct || $discount_pct < 0;
    $discount_pct = 50 if $discount_pct > 50;

    my $discount_cents = int(($subtotal_cents * $discount_pct) / 100);
    my $total_cents = $subtotal_cents - $discount_cents;
    return $total_cents;
}

my $subtotal = $ARGV[0] // 1999;
my $discount = $ARGV[1] // 15;
print calculate_total($subtotal, $discount) . "\n";
