<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'shop_id',
    'phone',
    'channel',
    'code_hash',
    'expires_at',
    'attempts',
    'verified_at',
    'verification_token',
    'used_at',
    'request_ip',
])]
class OrderOtp extends Model
{
    use BelongsToShop;

    protected $table = 'order_otps';

    protected $hidden = [
        'code_hash',
        'verification_token',
    ];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'verified_at' => 'datetime',
            'used_at' => 'datetime',
            'attempts' => 'integer',
        ];
    }
}
